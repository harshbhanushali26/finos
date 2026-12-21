"""
FinOS — FastAPI application entry point (api/main.py)

Responsibilities:
- Create the FastAPI app instance
- Register all routers under /api/v1/
- Call create_db() on startup
- Mount frontend/ as static files
- CORS for local development
"""

from contextlib import asynccontextmanager

from sqlalchemy import text
from core.database import engine

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from core.database import create_db
from api.routes import auth, chat, transactions, categories, analytics, budget, export, insights, payment_methods, imports
from config import CORS_ORIGINS, REDIS_URL


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Run startup tasks before the app begins accepting requests."""
    create_db()
    yield



app = FastAPI(
    title="FinOS API",
    version="1.0.0",
    description="Personal AI finance platform",
    lifespan=lifespan,
)

@app.get("/health", tags=["health"])
def health_check():
    """Verify DB (and Redis if configured) connectivity for load-balancer probes."""
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    if REDIS_URL:
        import redis
        redis.Redis.from_url(REDIS_URL).ping()
    return {"status": "ok"}


# ── CORS ───────────────────────────────────────────────────────────────────
# Allow all origins in development. Tighten in production.

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Routers ────────────────────────────────────────────────────────────────

PREFIX = "/api/v1"

app.include_router(auth.router,             prefix=PREFIX)
app.include_router(transactions.router,     prefix=PREFIX)
app.include_router(categories.router,       prefix=PREFIX)
app.include_router(analytics.router,        prefix=PREFIX)
app.include_router(budget.router,           prefix=PREFIX)
app.include_router(export.router,           prefix=PREFIX)
app.include_router(chat.router,             prefix=PREFIX)
app.include_router(insights.router,         prefix=PREFIX)
app.include_router(payment_methods.router,  prefix=PREFIX)
app.include_router(imports.router,          prefix=PREFIX)

# ── Static files ───────────────────────────────────────────────────────────
# Prefer the built React SPA (web/dist); fall back to legacy frontend/ if present.
# Mount last so /api/* and /health routes take priority.
import os

for static_dir in ("web/dist", "frontend"):
    if os.path.isdir(static_dir):
        app.mount("/", StaticFiles(directory=static_dir, html=True), name="frontend")
        break


