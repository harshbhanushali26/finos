"""api/routes/imports.py — Receipt scan, CSV/SMS import, and HITL staging routes."""

from datetime import date as dt_date
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlmodel import Session, select

from agent.vision import MissingApiKeyError, extract_receipt, resolve_gemini_key
from api.deps import get_current_user, get_db
from config import MAX_RECEIPT_BYTES
from core.importer import parse_csv_to_staging, parse_sms_to_staging, stage_item
from core.models import Category, StagedTransaction, User
from core.services import ServiceStatus, create_transaction

router = APIRouter(tags=["imports"])


class SmsImportRequest(BaseModel):
    messages: list[str]


class StagingApproveRequest(BaseModel):
    amount: Optional[float] = None
    type: Optional[str] = None
    category: Optional[str] = None
    payment_method: Optional[str] = None
    date: Optional[dt_date] = None
    note: Optional[str] = None


class BulkApproveRequest(BaseModel):
    ids: list[int]


@router.post("/imports/receipt", status_code=status.HTTP_201_CREATED)
async def import_receipt(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if file.content_type not in ("image/jpeg", "image/png", "image/webp"):
        raise HTTPException(status_code=415, detail="Only JPEG, PNG, or WebP receipt images are supported.")
    data = await file.read()
    if len(data) > MAX_RECEIPT_BYTES:
        raise HTTPException(status_code=413, detail="Receipt image exceeds 5 MB limit.")

    try:
        api_key = resolve_gemini_key(db, current_user.id)
    except MissingApiKeyError as e:
        raise HTTPException(status_code=400, detail=str(e))

    cats = [c.name for c in db.exec(select(Category).where(Category.user_id == current_user.id)).all()]
    try:
        items = extract_receipt(data, file.content_type, api_key, cats)
    except Exception:
        import logging
        logging.getLogger("finos.vision").exception("receipt_extraction_failed")
        raise HTTPException(
            status_code=502,
            detail="Could not read receipt — please retry or try a clearer photo.",
        )

    staged, skipped = 0, 0
    for idx, parsed in enumerate(items):
        created = stage_item(
            db,
            user_id=current_user.id,
            source_type="receipt",
            raw_key_text=f"{file.filename}:{len(data)}:{idx}:{parsed.model_dump_json()}",
            raw_payload=parsed.model_dump(mode="json"),
            amount=parsed.amount,
            type_=parsed.type,
            category=parsed.category,
            payment_method=parsed.payment_method,
            txn_date=parsed.date,
            note=parsed.merchant_or_note,
            confidence=parsed.confidence,
        )
        if created:
            staged += 1
        else:
            skipped += 1
    db.commit()
    return {"staged": staged, "skipped": skipped}


@router.post("/imports/csv", status_code=status.HTTP_201_CREATED)
async def import_csv(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = await file.read()
    if len(data) > MAX_RECEIPT_BYTES:
        raise HTTPException(status_code=413, detail="CSV file exceeds 5 MB limit.")
    return parse_csv_to_staging(db, current_user.id, data)


@router.post("/imports/sms", status_code=status.HTTP_201_CREATED)
def import_sms(
    body: SmsImportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return parse_sms_to_staging(db, current_user.id, body.messages)


@router.get("/staging")
def list_staging(
    status_filter: str = "pending",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(StagedTransaction)
        .where(StagedTransaction.user_id == current_user.id, StagedTransaction.status == status_filter)
        .order_by(StagedTransaction.created_at.desc())
    )
    return db.exec(stmt).all()


@router.post("/staging/{staged_id}/approve")
def approve_staged(
    staged_id: int,
    body: StagingApproveRequest = StagingApproveRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = db.exec(
        select(StagedTransaction).where(StagedTransaction.id == staged_id, StagedTransaction.user_id == current_user.id)
    ).first()
    if not item or item.status != "pending":
        raise HTTPException(status_code=404, detail="Pending staged item not found.")

    res = create_transaction(
        db,
        current_user.id,
        type_=body.type or item.type,
        amount=body.amount if body.amount is not None else item.amount,
        category=body.category or item.category,
        date=body.date or item.date,
        note=body.note if body.note is not None else item.note,
        payment_method=body.payment_method if body.payment_method is not None else item.payment_method,
        allow_create_category=True,
        allow_create_payment_method=True,
    )
    if res.status == ServiceStatus.VALIDATION_ERROR:
        raise HTTPException(status_code=422, detail=res.error_message)

    item.status = "approved"
    db.add(item)
    db.commit()
    return {"approved": item.id, "transaction_id": res.transaction.id, "is_duplicate": res.is_duplicate}


@router.post("/staging/bulk-approve")
def bulk_approve_staged(
    body: BulkApproveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    approved_ids = []
    for sid in body.ids:
        item = db.exec(
            select(StagedTransaction).where(
                StagedTransaction.id == sid,
                StagedTransaction.user_id == current_user.id,
                StagedTransaction.status == "pending",
            )
        ).first()
        if not item:
            continue
        res = create_transaction(
            db,
            current_user.id,
            type_=item.type,
            amount=item.amount,
            category=item.category,
            date=item.date,
            note=item.note,
            payment_method=item.payment_method,
            allow_create_category=True,
            allow_create_payment_method=True,
        )
        if res.transaction:
            item.status = "approved"
            db.add(item)
            approved_ids.append(sid)
    db.commit()
    return {"approved_count": len(approved_ids), "approved_ids": approved_ids}


@router.delete("/staging/{staged_id}", status_code=status.HTTP_204_NO_CONTENT)
def reject_staged(
    staged_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = db.exec(
        select(StagedTransaction).where(StagedTransaction.id == staged_id, StagedTransaction.user_id == current_user.id)
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Staged item not found.")
    item.status = "rejected"
    db.add(item)
    db.commit()