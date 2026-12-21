"""agent/vision.py — Gemini / Gemma multimodal receipt extraction with BYOK."""

import os
import json
import re
from datetime import date as dt_date
from typing import Literal, Optional

from google import genai
from google.genai import types
from google.genai import errors as genai_errors
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from config import BYOK_REQUIRED, VISION_MODEL
from core.crypto import decrypt_api_key
from core.models import UserApiKey
from cryptography.fernet import InvalidToken


VISION_FALLBACKS = [
    VISION_MODEL,
    "gemini-3.5-flash-lite",
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
]

class MissingApiKeyError(Exception):
    """Raised when no user Gemini key is configured and BYOK is required."""


class ReceiptExtraction(BaseModel):
    amount: float = Field(gt=0)
    type: Literal["income", "expense"] = "expense"
    category: str = "Other"
    payment_method: Optional[str] = None
    date: dt_date
    merchant_or_note: str = ""
    confidence: float = Field(ge=0.0, le=1.0, default=0.85)


class ReceiptBatch(BaseModel):
    items: list[ReceiptExtraction]


def resolve_gemini_key(db: Session, user_id: int) -> str:
    rec = db.exec(
        select(UserApiKey).where(
            UserApiKey.user_id == user_id,
            UserApiKey.provider == "gemini",
        )
    ).first()
    if rec:
        try:
            return decrypt_api_key(rec.encrypted_key)
        except InvalidToken:
            raise MissingApiKeyError(
                "Saved Gemini key could not be decrypted. Please remove and re-save it in Settings → API Keys."
            )

    if not BYOK_REQUIRED:
        env_key = os.getenv("GEMINI_API_KEY", "").strip()
        if env_key:
            return env_key

    raise MissingApiKeyError(
        "No Gemini API key configured. Add your own key in Settings → API Keys to enable receipt scanning."
    )


def _parse_batch(raw: str) -> list[ReceiptExtraction]:
    text = (raw or "").strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[-1].rsplit("```", 1)[0].strip()

    # Extract JSON object or array if the model added surrounding text
    m = re.search(r"(\{.*\}|\[.*\])", text, re.DOTALL)
    if m:
        text = m.group(1)

    data = json.loads(text)
    if isinstance(data, list):
        return [ReceiptExtraction.model_validate(item) for item in data]
    if isinstance(data, dict) and "items" in data:
        return ReceiptBatch.model_validate(data).items
    return [ReceiptExtraction.model_validate(data)]


def extract_receipt(
    image_bytes: bytes,
    mime_type: str,
    api_key: str,
    categories: list[str],
) -> list[ReceiptExtraction]:
    client = genai.Client(api_key=api_key)
    today_str = dt_date.today().isoformat()
    cat_hint = ", ".join(categories) if categories else "Food, Transport, Shopping, Utilities, Health, Other"
    prompt = (
        f"Today's date is {today_str}. "
        "Extract ALL income and expense transactions from this receipt or note. "
        'Return ONLY valid JSON matching: {"items": [{"amount": number, "type": "expense"|"income", '
        '"category": string, "payment_method": string|null, "date": "YYYY-MM-DD", '
        '"merchant_or_note": string, "confidence": number}]}. '
        f"Pick the closest category from: [{cat_hint}]. "
        f"If the image says 'today' or has no readable date, use {today_str}. "
        "Set confidence between 0.0 and 1.0."
    )

    last_err = None
    for model_name in dict.fromkeys(VISION_FALLBACKS):
        use_json_mode = "gemma" not in model_name.lower()
        cfg = (
            types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ReceiptBatch,
                temperature=0.1,
            )
            if use_json_mode
            else types.GenerateContentConfig(temperature=0.1)
        )
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=[types.Part.from_bytes(data=image_bytes, mime_type=mime_type), prompt],
                config=cfg,
            )
            return _parse_batch(response.text)
        except genai_errors.APIError as e:
            last_err = e
            if e.code in (404, 429, 503):
                continue
            raise

    raise RuntimeError(f"All vision models failed: {last_err}")