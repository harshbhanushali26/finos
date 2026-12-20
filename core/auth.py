"""
FinOS — auth utilities (core/auth.py)

- Password hashing via bcrypt
- Stateless JWT tokens with jti revocation (Redis in prod, bounded in-memory fallback locally)
"""

import secrets
from collections import OrderedDict
from datetime import UTC, datetime, timedelta
from threading import Lock
from typing import Optional

import bcrypt
import jwt
from sqlmodel import Session

from config import JWT_ALGORITHM, JWT_SECRET, REDIS_URL, SESSION_EXPIRE_HOURS
from core.models import User

_redis_client = None
if REDIS_URL:
    import redis
    _redis_client = redis.Redis.from_url(REDIS_URL, decode_responses=True)

_revoked_local: OrderedDict[str, float] = OrderedDict()
_revoked_lock = Lock()


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())


def _is_revoked(jti: str) -> bool:
    if _redis_client is not None:
        return bool(_redis_client.exists(f"finos:revoked:{jti}"))
    now = datetime.now(UTC).timestamp()
    with _revoked_lock:
        exp = _revoked_local.get(jti)
        if exp is None:
            return False
        if exp < now:
            _revoked_local.pop(jti, None)
            return False
        return True


def _revoke_jti(jti: str, exp_ts: float) -> None:
    ttl = max(1, int(exp_ts - datetime.now(UTC).timestamp()))
    if _redis_client is not None:
        _redis_client.setex(f"finos:revoked:{jti}", ttl, "1")
        return
    with _revoked_lock:
        _revoked_local[jti] = exp_ts
        if len(_revoked_local) > 8192:
            _revoked_local.popitem(last=False)


def create_token(user_id: int, db: Session) -> str:
    now = datetime.now(UTC)
    exp = now + timedelta(hours=SESSION_EXPIRE_HOURS)
    payload = {
        "sub": str(user_id),
        "jti": secrets.token_hex(16),
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def get_user_by_token(token: str, db: Session) -> Optional[User]:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError:
        return None

    jti = payload.get("jti")
    sub = payload.get("sub")
    if not jti or not sub or _is_revoked(jti):
        return None

    try:
        user_id = int(sub)
    except ValueError:
        return None
    return db.get(User, user_id)


def delete_token(token: str, db: Session) -> bool:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError:
        return False

    jti = payload.get("jti")
    exp = payload.get("exp")
    if not jti or not exp:
        return False
    _revoke_jti(jti, float(exp))
    return True