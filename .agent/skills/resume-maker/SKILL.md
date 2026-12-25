---
name: resume-maker
description: Architecture, run commands, and guardrails for the AI LaTeX Resume Builder Agent (Overleaf-Style Workspace).
---

# AI LaTeX Resume Builder Agent

## Architecture
- **Backend (`backend/`)**: FastAPI + SQLAlchemy + PostgreSQL (`JSONB` for `profiles.profile_json`) + JWT auth + `pypdf` / `python-docx` JD parser + `tectonic`/`pdflatex` LaTeX compiler + Gemini (`google-genai`) resume agent.
- **Frontend (`frontend/`)**: React + Vite + TypeScript + Tailwind CSS + `@monaco-editor/react` + `react-dropzone`.

## Key Guardrails
- **Zero Hallucination**: The AI agent must ONLY use facts, skills, projects, education, experience, and contact details present in the user's saved Master Profile.
- **Single-Page Enforcement**: `POST /api/resume/generate` checks `page_count` after compilation and runs a refinement pass if `page_count > 1`.

## Common Commands
- **Run Backend**: `cd backend; python -m uvicorn app.main:app --reload`
- **Run Backend Tests**: `cd backend; python -m pytest -v`
- **Run Frontend**: `cd frontend; npm run dev`
- **Build Frontend**: `cd frontend; npm run build`
