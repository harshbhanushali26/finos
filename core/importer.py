"""core/importer.py — CSV & SMS parsers with SHA-256 idempotency and duplicate matching."""

import csv
import hashlib
import io
import json
import re
from datetime import date as dt_date, datetime
from typing import Optional

from sqlmodel import Session, select

from core import shared_txns
from core.models import StagedTransaction

_AMT_RE = re.compile(r"(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)", re.IGNORECASE)
_CREDIT_RE = re.compile(r"\b(credited|received|deposited|refund)\b", re.IGNORECASE)
_DATE_RE = re.compile(r"\b(\d{4}-\d{2}-\d{2}|\d{2}[-/]\d{2}[-/]\d{4})\b")


def compute_source_hash(user_id: int, source_type: str, raw_text: str) -> str:
    payload = f"{user_id}:{source_type}:{raw_text.strip()}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def _parse_flexible_date(val: Optional[str]) -> dt_date:
    if not val:
        return dt_date.today()
    s = val.strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d-%b-%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return dt_date.today()


def stage_item(
    db: Session,
    *,
    user_id: int,
    source_type: str,
    raw_key_text: str,
    raw_payload: dict,
    amount: float,
    type_: str,
    category: str,
    payment_method: Optional[str],
    txn_date: dt_date,
    note: str,
    confidence: float = 1.0,
) -> Optional[StagedTransaction]:
    src_hash = compute_source_hash(user_id, source_type, raw_key_text)
    existing = db.exec(
        select(StagedTransaction).where(
            StagedTransaction.user_id == user_id,
            StagedTransaction.source_hash == src_hash,
        )
    ).first()
    if existing:
        return None  # idempotent skip

    dup = shared_txns.find_duplicate(db, user_id, type_, amount, category, txn_date)
    item = StagedTransaction(
        user_id=user_id,
        source_type=source_type,
        source_hash=src_hash,
        raw_payload=json.dumps(raw_payload, default=str),
        amount=amount,
        type=type_,
        category=category,
        payment_method=payment_method,
        date=txn_date,
        note=note,
        confidence=confidence,
        duplicate_of_id=dup.id if dup else None,
        status="pending",
    )
    db.add(item)
    return item


def parse_csv_to_staging(db: Session, user_id: int, csv_bytes: bytes) -> dict:
    text = csv_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    added, skipped = 0, 0
    for idx, row in enumerate(reader):
        norm = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
        try:
            amount = abs(float(norm.get("amount", "0").replace(",", "")))
        except ValueError:
            skipped += 1
            continue
        if amount <= 0:
            skipped += 1
            continue

        raw_type = norm.get("type", "expense").lower()
        type_ = raw_type if raw_type in ("income", "expense") else "expense"
        category = norm.get("category") or "Other"
        pm = norm.get("payment_method") or norm.get("payment") or None
        txn_date = _parse_flexible_date(norm.get("date"))
        note = norm.get("note") or norm.get("description") or ""
        raw_key = f"{idx}:{json.dumps(norm, sort_keys=True)}"

        created = stage_item(
            db,
            user_id=user_id,
            source_type="csv",
            raw_key_text=raw_key,
            raw_payload=norm,
            amount=amount,
            type_=type_,
            category=category,
            payment_method=pm,
            txn_date=txn_date,
            note=note,
            confidence=1.0,
        )
        if created:
            added += 1
        else:
            skipped += 1
    db.commit()
    return {"staged": added, "skipped": skipped}

_SMS_CATEGORY_RULES: list[tuple[tuple[str, ...], str]] = [
    (("swiggy", "zomato", "restaurant", "cafe", "coffee", "food", "blinkit", "zepto", "bigbasket"), "Food"),
    (("uber", "ola", "rapido", "metro", "irctc", "petrol", "fuel", "flight"), "Transport"),
    (("amazon", "flipkart", "myntra", "ajio", "mall", "store"), "Shopping"),
    (("netflix", "spotify", "prime", "hotstar", "movie", "pvr", "inox"), "Entertainment"),
    (("electricity", "water", "gas", "broadband", "jio", "airtel", "recharge", "bill"), "Utilities"),
    (("pharmacy", "apollo", "hospital", "clinic", "medical", "1mg"), "Health"),
    (("rent", "landlord", "maintenance"), "Rent"),
    (("salary", "payroll", "stipend"), "Salary"),
]


def _infer_sms_category(text: str, type_: str) -> str:
    lower = text.lower()
    for keywords, category in _SMS_CATEGORY_RULES:
        if any(kw in lower for kw in keywords):
            return category
    return "Other"

def parse_sms_to_staging(db: Session, user_id: int, messages: list[str]) -> dict:
    added, skipped = 0, 0
    for msg in messages:
        line = msg.strip()
        if not line:
            continue
        m = _AMT_RE.search(line)
        if not m:
            skipped += 1
            continue
        amount = float(m.group(1).replace(",", ""))
        if amount <= 0:
            skipped += 1
            continue

        type_ = "income" if _CREDIT_RE.search(line) else "expense"
        d_match = _DATE_RE.search(line)
        txn_date = _parse_flexible_date(d_match.group(1) if d_match else None)
        pm = "UPI" if "upi" in line.lower() else ("Card" if "card" in line.lower() else None)

        created = stage_item(
            db,
            user_id=user_id,
            source_type="sms",
            raw_key_text=line,
            raw_payload={"sms": line},
            amount=amount,
            type_=type_,
            category=_infer_sms_category(line, type_),
            payment_method=pm,
            txn_date=txn_date,
            note=line[:120],
            confidence=0.75,
        )
        if created:
            added += 1
        else:
            skipped += 1
    db.commit()
    return {"staged": added, "skipped": skipped}