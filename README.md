# 💸 FinOS
**Personal Finance Workspace, Multimodal Staging & Deterministic-Routed AI Agent**

[![Python 3.12+](https://img.shields.io/badge/python-3.12+-blue.svg)](https://www.python.org/downloads/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.138+-green.svg)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-TypeScript-61DAFB.svg)](https://react.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4.svg)](https://tailwindcss.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791.svg)](https://www.postgresql.org)
[![Redis](https://img.shields.io/badge/Redis-7-DC382D.svg)](https://redis.io)
[![Groq](https://img.shields.io/badge/LLM-Groq-orange.svg)](https://console.groq.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

FinOS is a full-stack personal finance platform pairing a high-craft React workspace with a deterministic-routed AI command palette, multimodal receipt scanner, and human-in-the-loop (HITL) transaction staging. All inputs—UI forms, `⌘K` chat, receipts, SMS, and CSV—write through the same validated service layer (`core/services.py`).

---

## 🖥️ Application Preview

### Landing & Unified Dashboard
| Landing Page | Unified Dashboard |
|---|---|
| <img src="assets/landing.png" width="100%" alt="FinOS Landing Page" /> | <img src="assets/dashboard.png" width="100%" alt="FinOS Unified Dashboard" /> |
| *Interactive ledger preview, architecture highlights & segmented auth* | *Single-page KPI cards, Cash Flow bar chart, Category donut & Budget overview* |

### Transactions & `⌘K` AI Command Palette
| Transactions Ledger | `⌘K` AI Assistant |
|---|---|
| <img src="assets/transactions.png" width="100%" alt="FinOS Transactions Ledger" /> | <img src="assets/ai-chat.png" width="100%" alt="FinOS Command Palette" /> |
| *Type-aware category filtering, date presets, summary strip & full pagination* | *Zero-token regex fast path & streaming Groq tool-calling agent* |

---

## ✨ Key Capabilities

- **Dual interaction model:** Log and query transactions via UI forms or plain-language `⌘K` chat—both paths share identical validation, duplicate detection, and case-insensitive category/payment-method resolution.
- **Multimodal Receipt Scan (BYOK):** Upload receipt or handwritten note photos (`JPEG`/`PNG`/`WebP`, resized client-side) to extract **multiple** income/expense entries via Gemini/Gemma (`google-genai`) with automatic fallback retries. Users store their own API key encrypted at rest (`UserApiKey` via Fernet).
- **SMS & CSV Ingestion + HITL Staging (`Import & Scan`):** Paste bank/UPI SMS messages or upload CSVs into a `StagedTransaction` review queue with SHA-256 idempotency, automatic `DUP` flagging against existing transactions, inline editing, and bulk approval.
- **3-tier agent router (0-token fast path):** Simple commands (`balance`, `show this month`, `spent 250 on food`) resolve locally via `agent/pattern_matcher.py` in **4–19ms with 0 LLM tokens**; complex queries fall through to Groq (`openai/gpt-oss-120b`) with intent-filtered tool schemas.
- **Persistent multi-turn memory & safe confirmations:** Conversation history (`AgentSessionRecord`) and pending delete/update/new-category confirmations (`AgentPendingAction`) persist in the database across restarts, with bounded per-user concurrency locking.
- **Multi-round tool calling & SSE streaming:** Supports sequential multi-month comparisons in a single turn, streamed over Server-Sent Events (`POST /api/v1/agent/chat`) with live status shimmer in the `⌘K` Command Palette.
- **Financial analytics & safe exports:** 6 deterministic pattern detectors (spending spikes, subscription creep, lifestyle inflation, weekend vs. weekday, time-of-month, new categories), 3-month spend forecast, 4 financial health sub-scores, and formula-sanitized CSV/JSON/Excel export.
- **Stateless JWT & Redis scaling:** `bcrypt` password hashing, HS256 JWT tokens with `jti` logout revocation, Redis-backed sliding-window rate limiting (with in-memory fallback for local dev/tests), and Alembic schema migrations.

---

## 🏛️ Architecture & Tech Stack

```mermaid
graph TD
    A[Chat Input / ⌘K] --> B{State Machine}
    B -- Pending Action --> C[Await Confirm / Select]
    B -- Idle --> D{Pattern Matcher}
    C --> E[Execute Tool → DB]
    D -- Regex Match --> F[Instant Response · 0 Tokens]
    D -- No Match --> G[Intent Classifier + LLM Loop]
    G --> H{Tool Call}
    H --> I[(PostgreSQL / SQLite)]
    I --> H
    H --> J[SSE Stream]

    K[Receipt / SMS / CSV] --> L[Vision / Parser + Dedup]
    L --> M[(StagedTransaction)]
    M -- HITL Approve --> I
```

- **Frontend (`web/`)**: React, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend (`api/`, `core/`)**: FastAPI, SQLModel / SQLAlchemy, Pydantic v2
- **Database & Migrations**: PostgreSQL 16 (`psycopg`), Alembic (`alembic upgrade head`)
- **Auth & Rate Limiting**: Stateless JWT (`PyJWT` + `bcrypt`), Redis-backed rate limiting (with in-memory fallback)
- **Infrastructure**: Multi-container `docker-compose.yml` (`app`, `db`, `redis`)

### Module Responsibilities

| Module | Responsibility |
|---|---|
| `web/` | React + TypeScript + Vite SPA (Dark/Light themes, collapsible `⌘B` sidebar, Landing page, unified Dashboard, Transactions, Import & Scan HITL queue, Budget, Manage, Export, Settings, and `⌘K` AI Command Palette) |
| `api/` | FastAPI app, `/health` (DB + Redis probe), stateless JWT Bearer auth, Redis/in-memory rate limiter, REST routes, SSE `/agent/chat`, `/imports` & `/staging` |
| `core/` | Pooled PostgreSQL / SQLite engine, SQLModel tables, Alembic-tracked models, Fernet BYOK crypto, CSV/SMS importer, `services.py`, shared queries |
| `agent/` | State-machine orchestrator, regex pattern matcher, keyword intent classifier, Groq LLM loop, Gemini/Gemma vision extractor (`vision.py`), insights, telemetry |
| `tools/` | 16 Pydantic-to-Groq tool schemas and thin handlers delegating to `core/services.py` |
| `alembic/` | Versioned database migrations (`alembic upgrade head` / `downgrade`) |
| `tests/` | 41 unit/API/mocked-LLM tests (`pytest`) + 53 deterministic routing/classifier evals |
| `evals/` | Golden dataset (`golden_dataset.json`) and runner (`run_evals.py`) measuring route, tools, grounding, and P50/P95 latency |

---

## 🔌 Core Endpoints

| Area | Endpoints |
|---|---|
| **Auth & BYOK** | `POST /api/v1/auth/signup`, `POST /login`, `POST /logout`, `GET/PUT /me`, `PUT /me/password`, `GET/PUT/DELETE /me/keys` |
| **Transactions** | `GET/POST /api/v1/transactions/`, `PUT/DELETE /api/v1/transactions/{id}` |
| **Imports & Staging** | `POST /api/v1/imports/{receipt,csv,sms}`, `GET /api/v1/staging`, `POST /staging/{id}/approve`, `POST /staging/bulk-approve`, `DELETE /staging/{id}` |
| **Analytics & Insights** | `GET /api/v1/analytics/{summary,breakdown,top,chart/line,chart/bar,forecast,health-score,calendar}`, `GET /api/v1/insights/` |
| **Budget & Manage** | `GET/POST /api/v1/budget/`, `GET /budget/{status,overspend}`, `GET/POST/DELETE /categories`, `/payment-methods` |
| **Agent, Export & Ops** | `POST /api/v1/agent/chat` (SSE), `POST /api/v1/agent/clear`, `GET /api/v1/export/{csv,json,excel}`, `GET /health` |

---

## 🚀 Quickstart

### Option A: Docker Compose (Recommended)
1. Copy `.env.example` to `.env` and set your secrets:
   - `JWT_SECRET_KEY` (32+ chars)
   - `KEY_ENCRYPTION_SECRET` (Fernet key or secret for BYOK keys)
   - `GROQ_API_KEY` (for AI Assistant)
   - `DATABASE_URL` & `REDIS_URL` (auto-wired inside `docker-compose.yml`)
2. Start PostgreSQL, Redis, and the FastAPI app:
   ```bash
   docker compose up --build
   ```

### Option B: Local Development
```bash
# 1. Backend dependencies & DB migrations
uv sync
uv run alembic upgrade head
uv run uvicorn api.main:app --reload

# 2. Frontend (in a second terminal)
cd web
npm install
npm run dev
```

---

## 🧪 Tests, Build & AI Evaluations

```bash
# 1. Run all unit, API, and mocked-LLM tests (works offline without external API keys)
uv run pytest -v

# 2. Run deterministic routing & classifier benchmark (53 cases)
uv run python -m tests.eval_agent

# 3. Run golden-dataset live evaluation against Groq (route, tool selection, numeric grounding, P50/P95 latency)
uv run python evals/run_evals.py

# 4. Verify frontend TypeScript & Vite production build
cd web && npm run build
```

**Observed Benchmark Highlights:**
- **Pattern Matcher (`eval_agent.py`):** 50.0% hit rate / 100.0% routing accuracy on the 32-query benchmark; **4–19ms** latency and **0 LLM tokens** on matched turns (vs. **519ms–2.2s** and **1.8k–8.3k tokens** on LLM turns).
- **Golden Dataset (`evals/run_evals.py`):** 100.0% route accuracy across 12 seeded cases (`evals/last_report.json`).

---

## 💬 Usage Examples

| Prompt | Route | Behavior |
|---|---|---|
| `balance` | Pattern Matcher | Instant monthly income, expenses, and balance (0 tokens) |
| `spent 250 on food via UPI` | Pattern Matcher | Logs ₹250 expense under Food via UPI (0 tokens) |
| `delete my last food expense` | State Machine | Stages candidates → asks number → confirms `yes`/`no` |
| `compare this month vs last month` | LLM + Tools | Calls `get_monthly_summary` sequentially and streams comparison |

### Password Reset (Admin CLI)

```bash
uv run python scripts/reset_password.py <username> <new_password>
```