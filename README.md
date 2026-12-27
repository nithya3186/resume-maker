# ResumeTex — AI LaTeX Resume Builder

An Overleaf-style, zero-hallucination AI resume builder that turns a saved **Master Profile** and any **Job Description** into a tailored, single-page **LaTeX resume** with live PDF preview.

---

## Features

- **Zero-Hallucination Generation**: The AI agent strictly uses facts, skills, projects, education, experience, and contact details from the user's saved Master Profile—it selects, prioritizes, and rephrases without inventing content.
- **Single-Page Enforcement**: Automatically compiles generated LaTeX to PDF, attempts an AI syntax-repair pass on compile errors, and runs a tightening pass if the output exceeds 1 page (preserving the valid PDF if tightening fails).
- **Overleaf-Style Workspace**: Split-screen **Monaco Editor** (with custom LaTeX syntax highlighting) + resizable divider + live PDF preview, `Ctrl/Cmd + S` / `Ctrl/Cmd + Enter` recompile shortcuts, **Copy LaTeX**, **Open PDF in new tab**, smart filenames, and a responsive mobile **Editor / Preview** tab switcher.
- **Resume History (PostgreSQL)**: Generated resumes are automatically saved per user with optional custom titles, load/recompile support, cross-user isolation, and delete confirmations.
- **Job Description Parsing**: Drag-and-drop upload (`.pdf`, `.docx` including tables, `.txt`, `.md`; max 5 MB) or paste text directly. Rejects legacy `.doc` files and warns on scanned/image-only PDFs.
- **Master Profile Management**: Structured form for Personal Info, Education, Experience, Projects, Skills, and Certifications with inline validation (required `Full Name`, email/URL format checks, blank-bullet cleanup, stable keys, and unsaved-changes warnings).
- **Hardened LaTeX Compilation**: Blocks dangerous LaTeX primitives (`\write18`, `\input`/`\include`, `\openin`/`\openout`, `\csname`, `\filecontents`, `\directlua`, `\import`, path traversal, etc.), runs `pdflatex` with `-no-shell-escape`, strips application secrets from subprocess environments, and enforces bounded concurrency and timeouts.
- **Production-Ready Auth & Safety**: `PyJWT` access tokens (`iat`/`type` claims), direct `bcrypt` password hashing (72-byte limit enforced), `ENVIRONMENT=production` secret guard, proxy-aware sliding-window rate limiting, and explicit CORS configuration.

---

## Architecture

```mermaid
flowchart LR
    U[User Browser] --> FE["Frontend (React + Vite + Monaco)"]
    FE -->|REST + JWT Bearer| BE["Backend (FastAPI)"]
    BE --> DB[("PostgreSQL (JSONB Profiles & Resumes)")]
    BE --> JD["JD Parser (pypdf / python-docx)"]
    BE --> LLM["LLM Agent (Gemini / OpenAI)"]
    BE --> TEX["LaTeX Compiler (tectonic / pdflatex)"]
    TEX --> PDF[Single-Page PDF]
```

---

## Project Structure

```text
.
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI app, CORS, lifespan table init, logging
│   │   ├── config.py                # Pydantic settings & DATABASE_URL normalization
│   │   ├── database.py              # SQLAlchemy engine & session dependency
│   │   ├── models.py                # User, Profile (JSONB), and Resume models
│   │   ├── schemas.py               # Request/response validation & payload limits
│   │   ├── auth.py                  # PyJWT tokens & direct bcrypt hashing
│   │   ├── rate_limit.py            # Proxy-aware sliding-window rate limiter
│   │   ├── routers/
│   │   │   ├── auth.py              # Register, login, and /me
│   │   │   ├── profile.py           # Master Profile GET/PUT
│   │   │   ├── jd.py                # Chunked JD file upload & parsing
│   │   │   └── resume.py            # Generate, compile, and history CRUD
│   │   └── services/
│   │       ├── jd_parser.py         # PDF/DOCX/TXT/MD text extraction & safety checks
│   │       ├── latex_compiler.py    # Security validation, safe env, tectonic/pdflatex
│   │       └── resume_agent.py      # Gemini/OpenAI prompts & error handling
│   ├── tests/
│   │   └── test_api.py              # Pytest suite (isolated in-memory DB)
│   ├── Dockerfile                   # Python 3.12 + pre-warmed tectonic cache
│   ├── .dockerignore
│   ├── .env.example
│   ├── requirements.txt             # Runtime dependencies
│   └── requirements-dev.txt         # Runtime + pytest/httpx
├── frontend/
│   ├── src/
│   │   ├── api/client.ts            # Fetch wrapper, error normalization, 401 handling
│   │   ├── context/AuthContext.tsx  # Auth state & safe localStorage parsing
│   │   ├── components/
│   │   │   ├── Navbar.tsx
│   │   │   └── ProtectedRoute.tsx
│   │   └── pages/
│   │       ├── LandingPage.tsx
│   │       ├── LoginPage.tsx
│   │       ├── RegisterPage.tsx
│   │       ├── ProfilePage.tsx
│   │       └── BuilderPage.tsx
│   ├── package.json
│   └── vite.config.ts               # Dev proxy (/api -> http://127.0.0.1:8000)
└── render.yaml                      # Render Free Tier blueprint (Docker API + Static Web)
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Backend** | FastAPI, SQLAlchemy 2, PostgreSQL (`JSONB` via `psycopg` v3), Pydantic v2 |
| **Auth & Security** | `PyJWT`, `bcrypt`, in-memory sliding-window rate limiting |
| **AI & Parsing** | `google-genai` (Gemini) / `openai`, `pypdf`, `python-docx` |
| **LaTeX** | `tectonic` (recommended for Linux/Docker) or `pdflatex` (TeX Live / MiKTeX) |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS v4, React Router v7 |
| **Editor & UI** | `@monaco-editor/react`, `react-dropzone`, `lucide-react` |

---

## Local Setup

### Prerequisites
- **Python 3.12+**
- **Node.js 20+** and `npm`
- **PostgreSQL 14+**
- **LaTeX compiler**: `tectonic` (recommended) or `pdflatex`
  - macOS: `brew install tectonic`
  - Windows / Linux: install [Tectonic](https://tectonic-typesetting.github.io/en-US/install.html) or TeX Live / MiKTeX

### 1. Database & Backend

```bash
# Create the PostgreSQL database
createdb -h localhost resume_maker

# Set up Python environment & install dependencies
cd backend
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt

# Configure environment variables
cp .env.example .env
# Edit backend/.env with your DATABASE_URL, a 32+ char JWT_SECRET_KEY, and API_KEY

# Start FastAPI dev server (http://127.0.0.1:8000)
python -m uvicorn app.main:app --reload
```

Interactive API docs are available at `http://127.0.0.1:8000/docs`.

### 2. Frontend

```bash
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` requests to `http://127.0.0.1:8000` automatically.

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default | Description |
| --- | --- | --- |
| `ENVIRONMENT` | `development` | Set to `production` to enforce strong `JWT_SECRET_KEY` at startup. |
| `DATABASE_URL` | `postgresql+psycopg://postgres:postgres@localhost:5432/resume_maker` | PostgreSQL connection string (`postgres://` and `postgresql://` are auto-normalized to `postgresql+psycopg://`). |
| `JWT_SECRET_KEY` | *(dev placeholder)* | Signing secret for JWTs. **Must be 32+ characters in production.** |
| `JWT_ALGORITHM` | `HS256` | JWT signing algorithm. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `1440` | Token expiration window (minutes). |
| `API_KEY` | `""` | API key for the configured LLM provider. |
| `LLM_PROVIDER` | `gemini` | `gemini` or `openai`. |
| `LLM_MODEL` | `gemini-2.5-flash` | Model name (automatically falls back to `gpt-4o-mini` if `openai` is selected with a `gemini*` model). |
| `LATEX_ENGINE` | `auto` | `auto`, `tectonic`, or `pdflatex`. |
| `MAX_CONCURRENT_COMPILES` | `2` | Max simultaneous LaTeX compiles (`1` recommended on 512 MB RAM). |
| `TRUST_PROXY_HEADERS` | `false` | Set `true` behind reverse proxies (e.g. Render) to rate-limit by `X-Forwarded-For`. |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed frontend origins. |

### Frontend

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api` | Full backend API base URL for split deployments (e.g. `https://resume-maker-api.onrender.com/api`). |

---

## API Reference

All endpoints except `/api/health`, `/api/auth/register`, and `/api/auth/login` require `Authorization: Bearer <token>`.

| Method | Endpoint | Rate Limit | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | — | Health check |
| `POST` | `/api/auth/register` | 5 / min / IP | Register account & create empty profile |
| `POST` | `/api/auth/login` | 10 / min / IP | Authenticate and receive JWT |
| `GET` | `/api/auth/me` | — | Get current user & `has_profile` status |
| `GET` | `/api/profile` | — | Retrieve saved Master Profile |
| `PUT` | `/api/profile` | — | Validate & save Master Profile |
| `POST` | `/api/jd/parse` | — | Upload JD file (`.pdf`, `.docx`, `.txt`, `.md`, ≤ 5 MB) and extract text |
| `POST` | `/api/resume/generate` | 10 / min / user | Tailor LaTeX to JD, compile, repair/tighten, and save to history |
| `POST` | `/api/resume/compile` | 30 / min / user | Recompile LaTeX to PDF (updates saved resume if `resume_id` is passed) |
| `GET` | `/api/resume/history` | — | List saved resumes (newest updated first) |
| `GET` | `/api/resume/history/{id}` | — | Load a saved resume's JD and LaTeX source |
| `DELETE` | `/api/resume/history/{id}` | — | Delete a saved resume |

---

## Testing & Verification

```bash
# Backend test suite (runs against isolated in-memory DB with foreign keys enabled)
cd backend
python -m pytest -v

# Frontend type-check & production build
cd frontend
npm run build
```

---

## Deployment (Render Free Tier)

This repository includes a ready-to-use **`render.yaml`** Blueprint and **`backend/Dockerfile`**:

1. **PostgreSQL**: Create a free PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com) (recommended since Render Free Postgres expires after 30 days).
2. **Backend (`resume-maker-api`)**: Docker web service using `backend/Dockerfile`, which installs the ~20 MB `tectonic` static binary and pre-warms its TeX package cache into `/opt/tectonic-cache` during build for fast, offline-safe runtime compiles within 512 MB RAM.
   - Set `DATABASE_URL`, `API_KEY`, and `CORS_ORIGINS` (your frontend URL) in the Render dashboard.
   - `ENVIRONMENT=production`, `LATEX_ENGINE=tectonic`, `MAX_CONCURRENT_COMPILES=1`, `TRUST_PROXY_HEADERS=true`, and a generated `JWT_SECRET_KEY` are pre-configured.
3. **Frontend (`resume-maker-web`)**: Static site publishing `frontend/dist` with a `/* → /index.html` SPA rewrite rule.
   - Set `VITE_API_BASE_URL` to `https://<your-backend>.onrender.com/api`.

---

## Notes

- **Multi-worker scaling**: The built-in rate limiter is in-memory per process; swap to a shared store (e.g., Redis) if scaling beyond 1 worker/instance.
- **Database migrations**: Schema creation currently runs via SQLAlchemy `create_all` on startup. Add Alembic before evolving production tables with existing data.
- **Zero-hallucination guarantee**: Always review the generated PDF before applying—the prompt enforces strict grounding in your Master Profile, and the split-screen editor lets you adjust any wording or spacing directly.
