"""
FinOS — database models (core/models.py)

Five SQLModel tables. Design decisions:
- Transaction.category is a plain string (not FK) — matches expense-tracker behavior.
    Deleting a category does NOT break old transactions; they keep the string.
- Category deletion is blocked at the API layer (returns 400) if transactions exist.
- DependencyState is NOT a table — in-memory only (agent session).
- No Alembic in v1 — create_all() runs on startup.
- Budget includes created_at for audit trail.
"""

from datetime import datetime, date as dt_date, UTC
from typing import Optional
from sqlalchemy import Index, UniqueConstraint

from sqlmodel import Field, SQLModel


class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(unique=True, index=True)
    password_hash: str
    monthly_income: float = Field(default=0.0)
    currency: str = Field(default="INR")
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class Category(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id")
    name: str = Field(index=True)
    type: str                                                   # "income" or "expense"
    is_default: bool = Field(default=False)                     # True = seeded at signup for defaults(not by users)


class PaymentMethod(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id")
    name: str = Field(index=True)
    is_default: bool = Field(default=False)


class Transaction(SQLModel, table=True):
    __table_args__ = (
        Index("ix_txn_user_date", "user_id", "date"),
        Index("ix_txn_user_cat", "user_id", "category"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    amount: float
    type: str
    category: str                                               # stored as string — no FK by design
    payment_method: str | None = Field(default=None)
    date: dt_date = Field(index=True)
    note: str = Field(default="")
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class Budget(SQLModel, table=True):
    __table_args__ = (
        UniqueConstraint("user_id", "category", name="uq_budget_user_cat"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id")
    category: str
    monthly_limit: float
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class Session(SQLModel, table=True):
    """Auth session — maps a random token to a user_id."""
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id")
    token: str = Field(unique=True, index=True)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    expires_at: Optional[datetime] = Field(default=None)


class AgentSessionRecord(SQLModel, table=True):
    """Persists conversation history across server restarts."""
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True, unique=True)
    history_json: str = Field(default="[]")
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class AgentPendingAction(SQLModel, table=True):
    """Persists active confirmation and candidate selection states in DB."""
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True, unique=True)
    mode: str = Field(default="idle")           # "idle" | "await_select" | "await_confirm"
    action_type: Optional[str] = Field(default=None)
    payload_json: str = Field(default="{}")     # Serialized pending action details
    candidates_json: str = Field(default="[]")   # Serialized candidates list
    step_storage_json: str = Field(default="{}") # Stored view step outputs
    step_counter: int = Field(default=0)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class UserApiKey(SQLModel, table=True):
    """Encrypted per-user API keys (BYOK) for vision/LLM features."""
    __table_args__ = (
        UniqueConstraint("user_id", "provider", name="uq_apikey_user_provider"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    provider: str = Field(index=True)          # "gemini" | "groq"
    encrypted_key: str
    masked_key: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))


class StagedTransaction(SQLModel, table=True):
    """Human-in-the-loop staging queue for receipts, SMS, and CSV imports."""
    __table_args__ = (
        Index("ix_staged_user_status", "user_id", "status"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    source_type: str                           # "receipt" | "sms" | "csv"
    source_hash: str = Field(index=True)
    raw_payload: str = Field(default="{}")
    amount: float
    type: str = Field(default="expense")
    category: str = Field(default="Other")
    payment_method: Optional[str] = Field(default=None)
    date: dt_date = Field(index=True)
    note: str = Field(default="")
    confidence: float = Field(default=1.0)
    duplicate_of_id: Optional[int] = Field(default=None, foreign_key="transaction.id")
    status: str = Field(default="pending")     # "pending" | "approved" | "rejected"
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))