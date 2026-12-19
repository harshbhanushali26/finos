"""core/crypto.py — Fernet encryption & masking for user-supplied API keys (BYOK)."""

import base64
import hashlib

from cryptography.fernet import Fernet

from config import KEY_ENCRYPTION_SECRET


def _fernet() -> Fernet:
    digest = hashlib.sha256(KEY_ENCRYPTION_SECRET.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_api_key(raw_key: str) -> str:
    return _fernet().encrypt(raw_key.strip().encode("utf-8")).decode("utf-8")


def decrypt_api_key(token: str) -> str:
    return _fernet().decrypt(token.encode("utf-8")).decode("utf-8")


def mask_api_key(raw_key: str) -> str:
    s = raw_key.strip()
    if len(s) <= 8:
        return "****"
    return f"{s[:4]}...{s[-4:]}"