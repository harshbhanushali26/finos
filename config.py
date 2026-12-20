"""
FinOS — app-wide constants.
All paths, model names, limits, and defaults live here.
Nothing else should be hardcoded anywhere in the project.
"""

import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

# ── Paths & Database ───────────────────────────────────────────────────────
BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = Path(os.getenv("FINOS_DB_PATH", DATA_DIR / "finos.db"))

# Ensure parent directory exists when using local SQLite
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

# Examples:
#   PostgreSQL (sync/Alembic): postgresql+psycopg://finos:finos@localhost:5432/finos
#   PostgreSQL (async):        postgresql+asyncpg://finos:finos@localhost:5432/finos
#   Local SQLite fallback:     sqlite:///.../data/finos.db
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DB_PATH}")
ASYNC_DATABASE_URL = os.getenv(
    "ASYNC_DATABASE_URL",
    DATABASE_URL.replace("postgresql+psycopg://", "postgresql+asyncpg://", 1)
    if DATABASE_URL.startswith("postgresql+psycopg://")
    else DATABASE_URL,
)

# ── LLM ────────────────────────────────────────────────────────────────────
MODEL_NAME       = "openai/gpt-oss-120b"
MAX_TOKENS       = 1024
GROQ_TEMPERATURE = 0.2   # low — finance responses should be deterministic

# ── Agent ──────────────────────────────────────────────────────────────────
MAX_HISTORY_MESSAGES = 20   # auto-clear conversation after this many turns
MODEL                = "openai/gpt-oss-120b"  # alias — agent/core.py imports MODEL
MAX_TOOL_CALLS       = 5
DEBUG                = False
TOOL_RESULTS_TO_KEEP    = 4
TOOL_RESULT_TRIM_LENGTH = 60

# ── Vision & BYOK ──────────────────────────────────────────────────────────
VISION_MODEL = os.getenv("FINOS_VISION_MODEL", "gemma-4-26b-a4b-it")    # gemma-4-31b-it
MAX_RECEIPT_BYTES = 5 * 1024 * 1024  # 5 MB
BYOK_REQUIRED = os.getenv("FINOS_BYOK_REQUIRED", "true").lower() == "true"
KEY_ENCRYPTION_SECRET = os.getenv("FINOS_KEY_SECRET", "dev-insecure-key-secret-change-me-in-prod")

# ── Auth & Security ────────────────────────────────────────────────────────
TOKEN_EXPIRE_DAYS = 7
SESSION_EXPIRE_HOURS = int(os.getenv("FINOS_SESSION_HOURS", "24"))
JWT_SECRET = os.getenv("FINOS_JWT_SECRET", KEY_ENCRYPTION_SECRET)
JWT_ALGORITHM = "HS256"
REDIS_URL = os.getenv("REDIS_URL", "")
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv("FINOS_CORS_ORIGINS", "http://localhost:8000,http://127.0.0.1:8000").split(",")
    if o.strip()
]

# ── Defaults ───────────────────────────────────────────────────────────────
DEFAULT_CURRENCY = "INR"

# ── Default categories seeded for every new user ───────────────────────────
DEFAULT_INCOME_CATEGORIES = [
    "Salary", "Freelance", "Bonus", "Interest", "Other"
]

DEFAULT_EXPENSE_CATEGORIES = [
    "Food", "Rent", "Utilities", "Transport", "Entertainment",
    "Health", "Shopping", "Other"
]


DEFAULT_PAYMENT_METHODS = [
    "Cash", "Card", "UPI", "Bank Transfer"
] 
