"""tests/test_api_core.py — Integration tests for auth, budget, categories, payment methods, analytics, export, and health."""

from types import SimpleNamespace
import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine
from sqlmodel.pool import StaticPool

from api.deps import get_db
from api.main import app
from api.rate_limit import auth_limiter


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


def _signup_headers(client: TestClient, username: str = "alice_test", password: str = "secret123") -> dict:
    res = client.post("/api/v1/auth/signup", json={"username": username, "password": password})
    assert res.status_code == 201
    token = res.json()["token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_endpoint(client: TestClient):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_auth_signup_login_me_update_and_logout_revokes_token(client: TestClient):
    headers = _signup_headers(client)

    # GET /me
    me_res = client.get("/api/v1/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["username"] == "alice_test"

    # PUT /me (valid & negative)
    put_ok = client.put("/api/v1/auth/me", json={"monthly_income": 75000}, headers=headers)
    assert put_ok.status_code == 200
    assert put_ok.json()["monthly_income"] == 75000

    put_bad = client.put("/api/v1/auth/me", json={"monthly_income": -100}, headers=headers)
    assert put_bad.status_code == 422

    # Logout revokes current token
    out_res = client.post("/api/v1/auth/logout", headers=headers)
    assert out_res.status_code == 200
    after_out = client.get("/api/v1/auth/me", headers=headers)
    assert after_out.status_code == 401


def test_categories_and_payment_methods_delete_guards(client: TestClient):
    headers = _signup_headers(client)

    cat_res = client.post("/api/v1/categories/", json={"name": "Coffee", "type": "expense"}, headers=headers)
    assert cat_res.status_code == 201
    cat_id = cat_res.json()["id"]

    pm_res = client.post("/api/v1/payment-methods/", json={"name": "Wallet"}, headers=headers)
    assert pm_res.status_code == 201
    pm_id = pm_res.json()["id"]

    # Create transaction using both
    txn_res = client.post(
        "/api/v1/transactions/",
        json={"type": "expense", "amount": 150, "category": "Coffee", "payment_method": "Wallet", "date": "2026-12-01"},
        headers=headers,
    )
    assert txn_res.status_code == 201

    # Deletion blocked while in use
    assert client.delete(f"/api/v1/categories/{cat_id}", headers=headers).status_code == 400
    assert client.delete(f"/api/v1/payment-methods/{pm_id}", headers=headers).status_code == 400


def test_budget_validation_and_status(client: TestClient):
    headers = _signup_headers(client)

    # Negative limit -> 422
    assert client.post("/api/v1/budget/", json={"category": "Food", "monthly_limit": -50}, headers=headers).status_code == 422
    # Unknown category -> 400
    assert client.post("/api/v1/budget/", json={"category": "NonExistent", "monthly_limit": 500}, headers=headers).status_code == 400
    # Valid budget (case-insensitive match to seeded "Food")
    ok = client.post("/api/v1/budget/", json={"category": "food", "monthly_limit": 2000}, headers=headers)
    assert ok.status_code == 201
    assert ok.json()["category"] == "Food"

    # Bad month param -> 422
    assert client.get("/api/v1/budget/status?month=bad", headers=headers).status_code == 422
    assert client.get("/api/v1/budget/status?month=2026-12", headers=headers).status_code == 200


def test_analytics_and_exports(client: TestClient):
    headers = _signup_headers(client)
    client.post(
        "/api/v1/transactions/",
        json={"type": "expense", "amount": 400, "category": "Food", "date": "2026-12-05", "note": "Lunch"},
        headers=headers,
    )

    summary = client.get("/api/v1/analytics/summary?period=monthly&month=2026-12", headers=headers)
    assert summary.status_code == 200
    assert summary.json()["expense"] == 400.0

    assert client.get("/api/v1/analytics/health-score", headers=headers).status_code == 200
    assert client.get("/api/v1/analytics/forecast", headers=headers).status_code == 200
    assert client.get("/api/v1/analytics/calendar?month=2026-12", headers=headers).status_code == 200

    csv_res = client.get("/api/v1/export/csv", headers=headers)
    assert csv_res.status_code == 200
    assert "Food" in csv_res.text

    xlsx_res = client.get("/api/v1/export/excel", headers=headers)
    assert xlsx_res.status_code == 200
    assert "spreadsheetml" in xlsx_res.headers["content-type"]