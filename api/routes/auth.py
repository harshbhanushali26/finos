"""
FinOS — auth routes (api/routes/auth.py)

POST /auth/signup  — create account, return token
POST /auth/login   — verify password, return token
GET  /auth/me      — return current user info
POST /auth/logout  — invalidate token
"""

import re
from fastapi import APIRouter, Depends, HTTPException, Request, status
from api.rate_limit import auth_limiter
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlmodel import Session, select

from api.deps import get_current_user, get_db
from api.schemas import LoginRequest, SignupRequest, TokenResponse, UserResponse, ChangePasswordRequest, UserUpdateRequest
from config import DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES, DEFAULT_PAYMENT_METHODS
from core.auth import create_token, delete_token, hash_password, verify_password
from core.models import Category, User, PaymentMethod

from api.rate_limit import get_client_ip

from core.models import UserApiKey
from core.crypto import encrypt_api_key, mask_api_key
from pydantic import BaseModel
from datetime import datetime, UTC

router = APIRouter(prefix="/auth", tags=["auth"])
USERNAME_RE = re.compile(r'^[a-zA-Z0-9_-]{5,30}$')

_bearer = HTTPBearer()

@router.put("/me", response_model=UserResponse)
def update_me(
    body: UserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if body.monthly_income is not None:
        if body.monthly_income < 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="monthly_income cannot be negative",
            )
        current_user.monthly_income = body.monthly_income
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/logout", status_code=status.HTTP_200_OK)
def logout(
    credentials: HTTPAuthorizationCredentials = Depends(_bearer),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    delete_token(credentials.credentials, db)
    return {"detail": "Logged out successfully"}



def _seed_defaults_for_new_user(user_id: int, db: Session) -> None:
    """Insert default income and expense categories for a new user."""

    for name in DEFAULT_INCOME_CATEGORIES:
        db.add(Category(user_id=user_id, name=name, type="income", is_default=True))

    for name in DEFAULT_EXPENSE_CATEGORIES:
        db.add(Category(user_id=user_id, name=name, type="expense", is_default=True))

    for name in DEFAULT_PAYMENT_METHODS:
        db.add(PaymentMethod(user_id=user_id, name=name, is_default=True))

    db.commit()


@router.post("/signup", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def signup(request: Request, body: SignupRequest, db: Session = Depends(get_db)):
    # Check username is not already taken

    client_ip = get_client_ip(request)
    auth_limiter.check(f"auth:{client_ip}")

    existing = db.exec(select(User).where(User.username ==  body.username)).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Username '{body.username}' is already taken",
        )

    if not USERNAME_RE.match(body.username):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Username must be 5–30 characters, using only letters, numbers, underscores, and hyphens",
        )

    if len(body.password) < 8:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Password must be at least 8 characters",
        )

    # Create User
    user = User(username=body.username, password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    db.refresh(user)

    # Seed default categories
    _seed_defaults_for_new_user(user.id, db)

    # Create and return session token
    token = create_token(user.id, db)
    return TokenResponse(token=token, username=user.username, user_id=user.id)


@router.post("/login", response_model=TokenResponse)
def login(request: Request, body: LoginRequest, db: Session = Depends(get_db)):

    client_ip = get_client_ip(request)
    auth_limiter.check(f"auth:{client_ip}")

    user = db.exec(select(User).where(User.username == body.username)).first()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )

    token = create_token(user.id, db)
    return TokenResponse(token=token, username=user.username, user_id=user.id)


@router.get("/me", response_model=UserResponse)
def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.put("/me/password", status_code=status.HTTP_200_OK)
def change_password(
    body: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    if not verify_password(body.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect",
        )

    if len(body.new_password) < 8:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="New password must be at least 8 characters",
        )

    current_user.password_hash = hash_password(body.new_password)
    db.add(current_user)
    db.commit()
    return {"detail": "Password updated successfully"}


class ApiKeyUpsert(BaseModel):
    provider: str  # "gemini" | "groq"
    api_key: str


@router.get("/me/keys")
def list_api_keys(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.exec(select(UserApiKey).where(UserApiKey.user_id == current_user.id)).all()
    return [{"provider": r.provider, "masked_key": r.masked_key, "updated_at": r.updated_at} for r in rows]


@router.put("/me/keys")
def save_api_key(
    body: ApiKeyUpsert,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    provider = body.provider.strip().lower()
    if provider not in ("gemini", "groq"):
        raise HTTPException(status_code=422, detail="provider must be 'gemini' or 'groq'")
    raw = body.api_key.strip()
    if len(raw) < 10:
        raise HTTPException(status_code=422, detail="API key looks too short")

    existing = db.exec(
        select(UserApiKey).where(UserApiKey.user_id == current_user.id, UserApiKey.provider == provider)
    ).first()
    enc = encrypt_api_key(raw)
    masked = mask_api_key(raw)
    if existing:
        existing.encrypted_key = enc
        existing.masked_key = masked
        existing.updated_at = datetime.now(UTC)
        db.add(existing)
    else:
        db.add(UserApiKey(user_id=current_user.id, provider=provider, encrypted_key=enc, masked_key=masked))
    db.commit()
    return {"provider": provider, "masked_key": masked}


@router.delete("/me/keys/{provider}", status_code=status.HTTP_204_NO_CONTENT)
def delete_api_key(
    provider: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.exec(
        select(UserApiKey).where(UserApiKey.user_id == current_user.id, UserApiKey.provider == provider.lower())
    ).first()
    if row:
        db.delete(row)
        db.commit()


