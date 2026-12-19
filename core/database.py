"""
FinOS — database engine and session factories (core/database.py)

Supports PostgreSQL (pooled sync + asyncpg) in production and SQLite WAL
for local development/tests.
"""

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlmodel import Session, SQLModel, create_engine

from config import ASYNC_DATABASE_URL, DATABASE_URL

_is_sqlite = DATABASE_URL.startswith("sqlite")

# ── Sync Engine (used by Alembic & existing sync services/agent tools) ────
if _is_sqlite:
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False},
        echo=False,
    )

    def _enable_wal(connection, _record):
        connection.execute("PRAGMA journal_mode=WAL;")
        connection.execute("PRAGMA foreign_keys=ON;")
        connection.execute("PRAGMA busy_timeout=5000;")

    event.listen(engine, "connect", _enable_wal)
else:
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
        echo=False,
    )


def get_session():
    """FastAPI dependency yielding a sync SQLModel Session."""
    with Session(engine) as session:
        yield session


# ── Async Engine (for new async endpoints in Phase 3+) ────────────────────
async_engine = (
    create_async_engine(
        ASYNC_DATABASE_URL,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
        echo=False,
    )
    if not _is_sqlite
    else None
)

AsyncSessionLocal = (
    async_sessionmaker(
        bind=async_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    if async_engine is not None
    else None
)


async def get_async_session():
    """FastAPI dependency yielding an AsyncSession (PostgreSQL)."""
    if AsyncSessionLocal is None:
        raise RuntimeError("AsyncSession requires a PostgreSQL ASYNC_DATABASE_URL.")
    async with AsyncSessionLocal() as session:
        yield session


def create_db():
    """Fallback table creation for local SQLite dev; production uses Alembic."""
    import core.models  # noqa: F401
    if _is_sqlite:
        SQLModel.metadata.create_all(engine)