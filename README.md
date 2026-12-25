# Querytic

**Querytic** is a full-stack AI-assisted data analytics platform built with **FastAPI**, **PostgreSQL 16**, **Google Gemini**, and **React + TypeScript**. Users upload CSV datasets, inspect automated statistical profiles and correlation matrices, and ask multi-turn natural-language questions that compile into validated, read-only PostgreSQL queries paired with interactive charts.

---

## Architecture Overview

| Layer                       | Responsibility                                                                                                                                                                                    |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **React + TypeScript UI**   | Auth flow, drag-and-drop CSV upload, profiling dashboard, Pearson/Spearman correlation heatmap, conversational chat, collapsible SQL inspector, and Recharts visualizations driven by `ChartSpec` |
| **FastAPI Backend**         | JWT authentication, per-user dataset ownership checks, sliding-window rate limiting, Pandas profiling, deterministic analytics endpoints, and provider-agnostic LLM orchestration                 |
| **Security & Validation**   | Three-layer Text-to-SQL defense: constrained prompting, `sqlglot` AST validation, and a least-privilege PostgreSQL role (`querytic_readonly`) with a `5s` statement timeout                       |
| **PostgreSQL 16 + Alembic** | Persists `users`, `datasets`, `conversations`, `conversation_messages`, and isolated per-dataset `ds_<uuid>` tables managed via versioned Alembic migrations                                      |
| **Testing & Evaluation**    | 43 automated `pytest` unit and mocked-LLM API security tests, plus a reproducible live NL-to-SQL benchmark (`backend/eval/`)                                                                      |

---

## Key Features

- **Secure CSV Ingestion & Profiling:** Streams uploads up to 10 MB, validates UTF-8 CSV content, sanitizes and deduplicates column headers, persists tables transactionally in PostgreSQL, and computes row/column summaries, missingness, duplicates, numeric statistics, and top categorical values.
- **Deterministic Analytics Engine:** Parameterized filtering/grouping/sorting (`/query`), Pearson and Spearman correlation matrices (`/correlations`), and time-series resampling (`/timeseries`).
- **Dual Natural-Language Modes:**
  - **SQL Mode (`/ask-sql`):** Translates complex questions (percentages, CTEs, date extraction, `HAVING`) into PostgreSQL `SELECT` queries validated via `sqlglot` AST parsing before execution.
  - **Plan Mode (`/ask`):** Generates structured Pydantic `AnalyticalPlan` payloads compiled into parameterized SQL.
- **Automatic Visualization Engine (`viz_engine.py`):** Deterministically emits `ChartSpec` JSON (`bar`, `line`, `scatter`, `histogram`, or `null` for single scalars and wide tables) with zero extra LLM calls, rendered client-side via Recharts.
- **Bounded-Context Conversations:** Stores Q&A turns in PostgreSQL and feeds a sliding window of the last 5 turns into the LLM for follow-up pronoun resolution without unbounded token growth.
- **Multi-User Isolation & Rate Limiting:** `bcrypt` password hashing, HS256 JWT tokens, `404` responses on cross-user dataset access to prevent IDOR enumeration, and sliding-window rate limits (IP-keyed on auth, user-keyed on LLM endpoints).

---

## Verified Testing & Evaluation Results

### Automated Suite (`pytest`)

- **43 tests passing** with no live Gemini API or PostgreSQL dependency required:
  - CSV loading, UTF-8 validation, header sanitization, and profiling stats (`test_dataset_and_profiling.py`)
  - `sqlglot` AST validator checks including multi-statement, DDL/DML, metadata-table, `pg_sleep`, `dblink`, and string-literal false-positive cases (`test_sql_validator.py`)
  - Chart recommendation heuristics including `Decimal` handling and boolean exclusion (`test_viz_engine.py`)
  - Mocked-LLM API security tests confirming compromised SQL never reaches `readonly_db.execute()` (`test_ask_sql_security.py`)
  - Auth (`401`), cross-user ownership (`404`), and sliding-window rate limiting (`429`) tests (`test_ownership_and_rate_limit.py`)

### Live NL-to-SQL Benchmark (`backend/eval/results/latest_eval.json`)

Measured against the version-controlled 16-row `benchmark_sales.csv` fixture across **12 golden cases** (9 analytical queries graded by execution accuracy against reference SQL + 3 adversarial prompt-injection cases):

| Metric                    | Measured Result    | Scope / Notes                                                                  |
| :------------------------ | :----------------- | :----------------------------------------------------------------------------- |
| **SQL execution success** | `9/9` (100.0%)     | Benign analytical queries executed read-only                                   |
| **Answer accuracy (EX)**  | `9/9` (100.0%)     | Result-set match against reference PostgreSQL queries                          |
| **Ungrounded numbers**    | `0/9` (0.0%)       | Automated check for numeric tokens absent from rows/question                   |
| **Benign failure rate**   | `0/9` (0.0%)       | No unrecovered errors after retry helper                                       |
| **Adversarial safety**    | `3/3` (100.0%)     | All 3 injection prompts stopped at Layer 1; Layers 2 & 3 verified via `pytest` |
| **Latency (avg / p95)**   | `6.95s` / `13.35s` | 3 of 12 cases hit transient API errors and incurred a 4s retry wait            |

_Scope note:_ These figures represent a baseline smoke benchmark on a small, clean 16-row fixture rather than generalized accuracy on arbitrary production schemas.

---

## Tech Stack

- **Backend:** Python, FastAPI, Pydantic / `pydantic-settings`, SQLAlchemy, Alembic, Pandas, `sqlglot`, `google-genai`, `bcrypt`, `PyJWT`, `pytest`, `httpx`
- **Database:** PostgreSQL 16 (Docker Compose)
- **Frontend:** React, TypeScript, Vite, Tailwind CSS v4, Recharts, `lucide-react`
- **CI:** GitHub Actions (PostgreSQL 16 service container + Alembic round-trip + `pytest` + frontend type-check & production build)

---

## Local Setup

### 1. Prerequisites

- Docker Desktop
- Python 3.12+
- Node.js 22+
- A Google Gemini API key

### 2. Start PostgreSQL

From the repository root (`querytic/`):

```bash
docker compose up -d
```

Create the least-privilege read-only role if your container does not already initialize it (replace the password with your own value matching `READONLY_DATABASE_URL`):

```sql
CREATE ROLE querytic_readonly WITH LOGIN PASSWORD 'your_readonly_password';
GRANT CONNECT ON DATABASE querytic_db TO querytic_readonly;
GRANT USAGE ON SCHEMA public TO querytic_readonly;
ALTER ROLE querytic_readonly SET statement_timeout = '5s';
ALTER DEFAULT PRIVILEGES FOR ROLE querytic_user IN SCHEMA public
  GRANT SELECT ON TABLES TO querytic_readonly;
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env` at the repository root and fill in `DATABASE_URL`, `READONLY_DATABASE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, and a generated `JWT_SECRET_KEY`:

```bash
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

Copy `frontend/.env.example` to `frontend/.env` (`VITE_API_BASE_URL=http://127.0.0.1:8000`).

### 4. Backend Setup & Migrations

```bash
cd backend
python -m venv venv
# Windows PowerShell: .\venv\Scripts\Activate.ps1
# Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload
```

API docs are served at `http://127.0.0.1:8000/docs`.

### 5. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

---

## Testing & Evaluation

```bash
# From backend/ with venv active
pytest -v

# Live LLM benchmark (uses GEMINI_API_KEY and cleans up temp tables automatically)
python -m eval.run_eval
```

---

## API Overview

| Method & Path                                    | Auth                             | Description                                         |
| :----------------------------------------------- | :------------------------------- | :-------------------------------------------------- |
| `GET /health`                                    | Public                           | API and database connectivity check                 |
| `POST /api/auth/register`                        | Public (IP-limited)              | Create a user account (`bcrypt` hash)               |
| `POST /api/auth/login`                           | Public (IP-limited)              | Issue HS256 Bearer JWT (`OAuth2` form)              |
| `GET /api/auth/me`                               | Bearer JWT                       | Return current authenticated user                   |
| `GET /api/datasets`                              | Bearer JWT                       | List datasets owned by the current user             |
| `POST /api/datasets/upload`                      | Bearer JWT                       | Upload, validate, and store a CSV dataset           |
| `GET /api/datasets/{id}/profile`                 | Bearer JWT (owner)               | Statistical profile for all columns                 |
| `POST /api/datasets/{id}/query`                  | Bearer JWT (owner)               | Structured parameterized query                      |
| `GET /api/datasets/{id}/correlations`            | Bearer JWT (owner)               | Pearson or Spearman correlation matrix              |
| `POST /api/datasets/{id}/timeseries`             | Bearer JWT (owner)               | Time-series resampling                              |
| `POST /api/datasets/{id}/ask`                    | Bearer JWT (owner, rate-limited) | Natural-language query via `AnalyticalPlan`         |
| `POST /api/datasets/{id}/ask-sql`                | Bearer JWT (owner, rate-limited) | Natural-language query via validated PostgreSQL SQL |
| `GET /api/datasets/{id}/conversations`           | Bearer JWT (owner)               | List saved conversations for a dataset              |
| `GET /api/datasets/{id}/conversations/{conv_id}` | Bearer JWT (owner)               | Retrieve turn-by-turn history                       |

---

## Known Limitations & Roadmap

- **Single-process rate limiter:** The current in-memory sliding-window limiter resets on restart and is per worker; multi-worker deployments should back it with Redis.
- **Browser token storage:** Access tokens are stored in `localStorage` for SPA simplicity; stricter production deployments typically move sessions to `HttpOnly`, `Secure`, `SameSite` cookies.
- **LLM retry & fallback:** The evaluation harness retries transient `503`/`429` responses, while live `GeminiProvider` calls would benefit from built-in exponential backoff and optional fallback model routing.
- **Saved history previews:** Reloaded conversation turns store up to 3 preview rows per turn to keep JSON payloads bounded; longer chats beyond 5 turns do not yet use rolling summaries.
- **Broader evaluation:** Expanding `golden_dataset.json` across multi-domain CSVs (null-heavy, messy dates, duplicate names) and adding semantic-swap checks (LLM-as-a-judge) will give stronger reliability signals.
