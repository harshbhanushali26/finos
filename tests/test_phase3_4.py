"""tests/test_phase3_4.py — Tests for export hardening, BYOK keys, SMS/CSV staging, and mocked receipt vision."""

from datetime import date
import io
import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from agent.vision import ReceiptExtraction
from api.deps import get_db
from api.main import app
from api.rate_limit import auth_limiter
from api.routes import imports as imports_route


@pytest.fixture(name="db")
def db_fixture():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session


@pytest.fixture(name="client")
def client_fixture(db: Session):
    auth_limiter._hits.clear()
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _signup_headers(client: TestClient, username: str = "phase3_user") -> dict:
    res = client.post("/api/v1/auth/signup", json={"username": username, "password": "password123"})
    assert res.status_code == 201
    return {"Authorization": f"Bearer {res.json()['token']}"}


def test_export_rejects_invalid_month_and_sanitizes_csv(client: TestClient):
    headers = _signup_headers(client, "export_tester")
    client.post(
        "/api/v1/transactions/",
        headers=headers,
        json={"type": "expense", "amount": 100, "category": "Food", "date": "2026-12-19", "note": "=CMD('calc')"},
    )

    bad = client.get("/api/v1/export/csv?month=not-a-month", headers=headers)
    assert bad.status_code == 422

    ok = client.get("/api/v1/export/csv?month=2026-12", headers=headers)
    assert ok.status_code == 200
    assert "'=CMD('calc')" in ok.text


def test_byok_key_lifecycle_and_missing_key_guard(client: TestClient):
    headers = _signup_headers(client, "byok_tester")

    # Missing key blocks receipt scan with 400
    img = io.BytesIO(b"\xff\xd8\xff\xe0fake-jpeg")
    no_key = client.post(
        "/api/v1/imports/receipt",
        headers=headers,
        files={"file": ("receipt.jpg", img, "image/jpeg")},
    )
    assert no_key.status_code == 400
    assert "Settings" in no_key.json()["detail"]

    # Save & verify masked output
    save = client.put("/api/v1/auth/me/keys", headers=headers, json={"provider": "gemini", "api_key": "AIzaSyTestKey123456"})
    assert save.status_code == 200
    assert save.json()["masked_key"] == "AIza...3456"

    listed = client.get("/api/v1/auth/me/keys", headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert "AIzaSyTestKey" not in listed.text

    # Delete key
    deleted = client.delete("/api/v1/auth/me/keys/gemini", headers=headers)
    assert deleted.status_code == 204


def test_sms_auto_categorization_idempotency_and_staging_flow(client: TestClient):
    headers = _signup_headers(client, "sms_tester")

    # Existing transaction to trigger DUP badge
    client.post(
        "/api/v1/transactions/",
        headers=headers,
        json={"type": "expense", "amount": 340, "category": "Food", "date": "2026-12-20", "note": "Lunch"},
    )

    sms_payload = {
        "messages": [
            "Rs. 340.00 debited via UPI to Swiggy on 20-12-2026",
            "Rs. 45000.00 credited on 20-12-2026 Salary",
        ]
    }
    res1 = client.post("/api/v1/imports/sms", headers=headers, json=sms_payload)
    assert res1.status_code == 201
    assert res1.json() == {"staged": 2, "skipped": 0}

    # Idempotent re-import skips duplicates
    res2 = client.post("/api/v1/imports/sms", headers=headers, json=sms_payload)
    assert res2.json() == {"staged": 0, "skipped": 2}

    staged = client.get("/api/v1/staging", headers=headers).json()
    assert len(staged) == 2
    swiggy = next(x for x in staged if x["amount"] == 340)
    salary = next(x for x in staged if x["amount"] == 45000)
    assert swiggy["category"] == "Food"
    assert swiggy["duplicate_of_id"] is not None
    assert salary["category"] == "Salary"
    assert salary["type"] == "income"

    # Reject duplicate, approve salary
    assert client.delete(f"/api/v1/staging/{swiggy['id']}", headers=headers).status_code == 204
    app_res = client.post(f"/api/v1/staging/{salary['id']}/approve", headers=headers, json={"note": "Dec Salary"})
    assert app_res.status_code == 200
    assert client.get("/api/v1/staging", headers=headers).json() == []


def test_csv_import_and_bulk_approve(client: TestClient):
    headers = _signup_headers(client, "csv_tester")
    csv_data = b"date,type,category,amount,note\n2026-12-19,expense,Food,120,Coffee\n2026-12-19,expense,Transport,80,Metro\n"

    res = client.post(
        "/api/v1/imports/csv",
        headers=headers,
        files={"file": ("txns.csv", io.BytesIO(csv_data), "text/csv")},
    )
    assert res.status_code == 201
    assert res.json() == {"staged": 2, "skipped": 0}

    ids = [x["id"] for x in client.get("/api/v1/staging", headers=headers).json()]
    bulk = client.post("/api/v1/staging/bulk-approve", headers=headers, json={"ids": ids})
    assert bulk.status_code == 200
    assert bulk.json()["approved_count"] == 2


def test_receipt_scan_mocked_multi_item(client: TestClient, monkeypatch):
    headers = _signup_headers(client, "vision_tester")
    client.put("/api/v1/auth/me/keys", headers=headers, json={"provider": "gemini", "api_key": "AIzaSyTestKey123456"})

    monkeypatch.setattr(
        imports_route,
        "extract_receipt",
        lambda *_args, **_kwargs: [
            ReceiptExtraction(amount=148, type="expense", category="Utilities", date=date(2026, 12, 19), merchant_or_note="Utilities", confidence=0.95),
            ReceiptExtraction(amount=50, type="income", category="Other", date=date(2026, 12, 19), merchant_or_note="Blessings", confidence=0.95),
        ],
    )

    res = client.post(
        "/api/v1/imports/receipt",
        headers=headers,
        files={"file": ("note.jpg", io.BytesIO(b"\xff\xd8\xff\xe0img"), "image/jpeg")},
    )
    assert res.status_code == 201
    assert res.json() == {"staged": 2, "skipped": 0}
    assert len(client.get("/api/v1/staging", headers=headers).json()) == 2