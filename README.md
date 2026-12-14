# DocPulse – Chat With Your Docs

A full-stack RAG assistant where users upload documents (`.pdf`, `.docx`, `.txt`, `.md`) and get streamed, citation-backed answers.

Tech Stack: React, TypeScript, Tailwind CSS, FastAPI, PostgreSQL, pgvector, Google Gemini API (`google-genai`).

## Features

- Upload PDF, DOCX, TXT, and Markdown files (20 MB limit, duplicate check).
- Filter documents before searching.
- Stream AI responses with clickable `[1]` citations and a Source Inspector drawer.
- Keep recent chat context and refuse off-topic questions.

## Setup

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` and `DATABASE_URL` (`doc_chat_rag`).

**Backend:**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

**Frontend:**
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

**Docker:**
```bash
docker compose up --build
```

Open `http://localhost:3000`.

## Architecture

```mermaid
flowchart LR
    U[React UI] -->|Upload / SSE Chat| API[FastAPI]
    API -->|Parse + 800c/150 Chunking| GEM[Gemini API]
    API -->|1536d Vectors + Metadata| DB[(PostgreSQL + pgvector)]
    API -->|Cosine Search + Top-5| DB
    API -->|Grounded Prompt + History| GEM
```

## RAG & Key Decisions

- Models: `gemini-3.5-flash-lite` for streaming chat (`2.5-flash` hit 404) and `gemini-embedding-001` (1536d) for embeddings.
- Storage & SDK: `PostgreSQL + pgvector` as a single store, with direct `google-genai` SDK calls instead of a wrapper framework.
- Chunking & Context: 800-char chunks (150 overlap) with page numbers; sends the last 6 chat turns and top 5 chunks.
- Guardrails & Logs: Refuses queries below `0.35` similarity, ignores instructions in docs, blocks scanned PDFs, and logs request latencies.
- Postgres Fallback: Native `pgvector` in Docker, JSON vector fallback on local Windows Postgres 18.
- 503 Recovery: 3-attempt retries, SSE `reset` event, and failed-turn DB cleanup for transient Gemini drops.
- UI (`DESIGN.md`): PayPal `DESIGN.md` layout with clickable `[1]` citations and a Source Inspector drawer.

## Productionizing on Cloud (AWS / GCP / Cloudflare)

- Move file uploads to S3/GCS/R2 and run parsing/embeddings in SQS or Cloud Tasks background workers.
- Run managed PostgreSQL with `pgvector` (RDS/Cloud SQL) plus Redis for rate limiting and caching.
- Add hybrid keyword + vector search, user authentication, and OpenTelemetry tracing.

## Testing & Engineering Standards

- Followed: `api/` -> `services/` -> `db/` layering, Pydantic config, 9 passing `pytest` tests, `tsc -b` + `vite build`, JSON logs, and Docker + Nginx SSE config.
- Skipped: User auth, OCR for scanned PDFs, Alembic migrations (used `create_all`), and running Docker locally (Docker Desktop was not installed, so live tests ran on Windows Postgres 18, `.venv`, and Vite).

```powershell
cd backend; .\.venv\Scripts\python.exe -m pytest -v
cd ..\frontend; npm run build
```

## How I Used AI Tools

- Used AI tools to scaffold FastAPI endpoints, React UI, and tests while I directed the architecture, DB schema, thresholds, and error handling.
- Maintained quality by locking the UI with `DESIGN.md`, splitting services into small modules, and testing live (catching the `2.5-flash` 404, local `pgvector` fallback, and `503` mid-stream drop).
- Do: Test real flows and failures live; review prompts, SQL, and retries.
- Don't: Commit `.env` secrets, add unneeded frameworks, or ship untested code.

## Future Improvements

- Async upload queue with progress updates.
- OCR for scanned PDFs and hybrid keyword + vector search.
- User authentication and automated RAG evaluation checks.

## Screenshots

### Upload Workspace
![Upload Workspace](screenshots/01-hero-empty-state.png)

### Answers with Citations
![Citations](screenshots/02-q1-summary-citations.png)

### Source Inspector
![Source Inspector](screenshots/03-q2-source-inspector.png)

### Experience Verification
![Experience Verification](screenshots/04-q3-experience-verification.png)

### Guardrail Refusal
![Guardrail Refusal](screenshots/05-q4-guardrail-refusal.png)
