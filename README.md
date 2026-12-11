# 💸 FinOS
**Personal Finance Dashboard & Deterministic-Routed AI Agent**

[![Python 3.12+](https://img.shields.io/badge/python-3.12+-blue.svg)](https://www.python.org/downloads/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.138+-green.svg)](https://fastapi.tiangolo.com)
[![SQLModel](https://img.shields.io/badge/SQLModel-0.0.38-blue.svg)](https://sqlmodel.tiangolo.com)
[![Groq](https://img.shields.io/badge/LLM-Groq-orange.svg)](https://console.groq.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

FinOS is a full-stack personal finance platform that pairs a REST dashboard with a conversational AI assistant over a single SQLite database. Both interfaces share the same validated service layer (`core/services.py`) and stay live in sync.

---

## 🖥️ Application Preview

### 📊 Main Dashboard
| Dark Mode | Light Mode |
|---|---|
| <img src="assets/Dashboard-dark.png" width="100%"> | <img src="assets/Dashboard-light.png" width="100%"> |

### 🎯 Budget Management
| Dark Mode | Light Mode |
|---|---|
| <img src="assets/Budget-dark.png" width="100%"> | <img src="assets/Budget-light.png" width="100%"> |

---

## ✨ Key Capabilities

- **Dual interaction model:** Log and query transactions via UI forms or plain-language chat—both paths share identical validation, duplicate detection, and case-insensitive category/payment-method resolution.
- **3-tier agent router (0-token fast path):** Simple commands (`balance`, `show this month`, `spent 250 on food`) resolve locally via `agent/pattern_matcher.py` in **4–19ms with 0 LLM tokens**; complex queries fall through to Groq (`openai/gpt-oss-120b`) with intent-filtered tool schemas.
- **Persistent multi-turn memory & safe confirmations:** Conversation history (`AgentSessionRecord`) and pending delete/update/new-category confirmations (`AgentPendingAction`) persist in SQLite across restarts, with per-user concurrency locking.
- **Multi-round tool calling & SSE streaming:** Supports sequential multi-month comparisons in a single turn, streamed over Server-Sent Events (`POST /api/v1/agent/chat`).
- **Financial analytics & insights:** 6 deterministic pattern detectors (spending spikes, subscription creep, lifestyle inflation, weekend vs. weekday, time-of-month, new categories), 3-month spend forecast, 4 financial health sub-scores, and CSV/JSON/Excel export.
- **Observability & evals:** Structured per-turn telemetry (`agent/telemetry.py`) logging route, intent, tools, token usage, and latency, backed by **36** unit/API/mocked-LLM tests, **53** deterministic routing/classifier evals, and a **12-case** golden-dataset live eval runner.
- **Hardened auth & API:** bcrypt password hashing, sliding 4-hour session expiry, single-token server-side logout revocation, sliding-window rate limiting on auth and chat, and a CLI lockout reset (`scripts/reset_password.py`).

---

## 🏛️ Architecture

```mermaid
graph TD
    A[Chat Input] --> B{State Machine}
    B -- Pending Action --> C[Await Confirm / Select]
    B -- Idle --> D{Pattern Matcher}
    C --> E[Execute Tool → DB]
    D -- Regex Match --> F[Instant Response · 0 Tokens]
    D -- No Match --> G[Intent Classifier + LLM Loop]
    G --> H{Tool Call}
    H --> I[(SQLite WAL)]
    I --> H
    H --> J[SSE Stream]
```

### Module Responsibilities

| Module | Responsibility |
|---|---|
| `api/` | FastAPI app, `/health` probe, Bearer auth, sliding-window rate limiter, REST routes, SSE `/agent/chat` |
| `core/` | SQLite WAL engine (`busy_timeout=5000`), SQLModel tables, bcrypt/session auth, `services.py`, shared queries |
| `agent/` | State-machine orchestrator, regex pattern matcher, keyword intent classifier, lazy Groq client, insights, telemetry |
| `tools/` | 16 Pydantic-to-Groq tool schemas and thin handlers delegating to `core/services.py` |
| `frontend/` | Vanilla HTML/CSS/JS SPA (Dashboard, Transactions, Budget, Manage, Export, Settings, Docked AI Drawer) |
| `tests/` | 36 unit/API/mocked-LLM tests (`pytest`) + 53 deterministic routing/classifier/state-machine evals |
| `evals/` | Golden dataset (`golden_dataset.json`) and runner (`run_evals.py`) measuring route, tools, grounding, and P50/P95 latency |

---

## 🔌 Core Endpoints

| Area | Endpoints |
|---|---|
| **Auth** | `POST /api/v1/auth/signup`, `POST /login`, `POST /logout`, `GET /PUT /me`, `PUT /me/password` |
| **Transactions** | `GET/POST /api/v1/transactions/`, `PUT/DELETE /api/v1/transactions/{id}` |
| **Analytics & Insights** | `GET /api/v1/analytics/{summary,breakdown,top,chart/line,chart/bar,forecast,health-score,calendar}`, `GET /api/v1/insights/` |
| **Budget & Manage** | `GET/POST /api/v1/budget/`, `GET /budget/{status,overspend}`, `GET/POST/DELETE /categories`, `/payment-methods` |
| **Agent, Export & Ops** | `POST /api/v1/agent/chat` (SSE), `POST /api/v1/agent/clear`, `GET /api/v1/export/{csv,json,excel}`, `GET /health` |

---

## 🛠️ Tech Stack

Python 3.12+ · `uv` · FastAPI · SQLModel · SQLite (WAL mode) · Groq (`openai/gpt-oss-120b`) · Vanilla HTML/CSS/JS · Chart.js · openpyxl · bcrypt · Docker

---

## 🚀 Getting Started

### Local Development

```bash
git clone https://github.com/harshbhanushali26/finos.git
cd finos
uv sync
```

Create a `.env` file in the project root:

```env
GROQ_API_KEY=gsk_your_api_key_here
```

Start the server:

```bash
uv run uvicorn api.main:app --reload --port 8000
```

- App: `http://localhost:8000`
- Swagger UI: `http://localhost:8000/docs`
- Health Check: `http://localhost:8000/health`

### Run with Docker

```bash
docker build -t finos .
docker run -d --name finos -p 8000:8000 -v finos_data:/data --env-file .env finos
```

Runs as non-root `appuser`, persists SQLite data in the `finos_data` volume at `/data/finos.db`, and includes a `/health` `HEALTHCHECK`.

---

## 🧪 Tests & AI Evaluations

```bash
# 1. Run all unit, API, and mocked-LLM tests (works offline without GROQ_API_KEY)
uv run pytest -v

# 2. Run deterministic routing & classifier benchmark (53 cases)
uv run python -m tests.eval_agent

# 3. Run golden-dataset live evaluation against Groq (route, tool selection, numeric grounding, P50/P95 latency)
uv run python evals/run_evals.py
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