# DocPulse — Chat With Your Docs

DocPulse is a full-stack RAG assistant where you can upload documents (`.pdf`, `.docx`, `.txt`, `.md`), filter which files to search, and get streamed answers with clickable source citations.

**Stack:** FastAPI · React + TypeScript + Tailwind CSS · PostgreSQL (`pgvector`) · Google Gemini API (`google-genai`)

---

## 1. Quick Setup

### Docker Compose
1. Copy `.env.example` to `.env` and add your `GEMINI_API_KEY`.
2. Run:
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost:3000`.

### Local Development
1. Copy `.env.example` to `.env`, set `GEMINI_API_KEY` and `DATABASE_URL` (PostgreSQL DB: `doc_chat_rag`).
2. **Backend:**
   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
   ```
3. **Frontend:**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
4. Open `http://localhost:5173`.

**Tests & Build:**
```powershell
cd backend; .\.venv\Scripts\python.exe -m pytest -v
cd ..\frontend; npm run build
```

---

## 2. Architecture Overview

```mermaid
flowchart LR
    U["React UI"] -->|"Upload / SSE Chat"| API["FastAPI Backend"]
    API -->|"Page Parse + 800c/150 Chunking"| GEM["Gemini API"]
    API -->|"1536d Vectors + Metadata"| DB["PostgreSQL + pgvector"]
    API -->|"Cosine Search (>= 0.35) + Top-5"| DB
    API -->|"Grounded Prompt + History"| GEM
```

---

## 3. RAG / LLM Decisions
- **Models:** Considered `gemini-2.5-flash` and `gemini-3.5-flash-lite`; chose `gemini-3.5-flash-lite` for streaming chat (`2.5-flash` gave a 404 for new keys) and `gemini-embedding-001` (`1536` dims) for embeddings.
- **Storage & SDK:** Chose `PostgreSQL + pgvector` over a separate vector DB so files, chat history, and vectors stay in one place, and used the `google-genai` SDK directly instead of a wrapper framework for full control over prompts and streaming.
- **Chunking & Prompting:** Split text into `800`-char chunks (`150` overlap) at natural breaks with page numbers. Each query sends the last `6` chat turns and top `5` chunks; the system prompt restricts answers to context with `[1]` citations and ignores instructions inside uploaded text.
- **Safety & Logs:** Enforces a `20 MB` cap, duplicate blocking, and scanned-PDF checks; refuses off-topic queries (`score < 0.35`) without calling the LLM; logs request timings.

---

## 4. Key Technical Decisions
1. **Docker + Local Postgres Support:** Added a fallback so the app uses native `pgvector` in Docker and JSON vector storage on local Windows Postgres 18 without changing setup.
2. **503 Mid-Stream Recovery:** Added 3-attempt retries with an SSE `reset` event and failed-turn DB cleanup after hitting transient Gemini `503` drops during live testing.
3. **Verifiable UI (`DESIGN.md`):** Followed the PayPal `DESIGN.md` style and added clickable `[1]` badges opening a Source Inspector drawer for every answer.

---

## 5. Productionizing on a Hyperscaler (AWS / GCP / Cloudflare)
To scale this for production, I would move uploaded files to **S3 / GCS / R2** and run parsing and embedding in background workers (**SQS / Cloud Tasks**) so large PDFs don't block API requests. I would use managed PostgreSQL with `pgvector` (**RDS / Cloud SQL**), add **Redis** for rate-limiting and caching, pair keyword search (`tsvector`) with vector search, and add user login plus tracing.

---

## 6. Engineering Standards Followed & Skipped
- **Followed:** Clean folder separation (`api/`, `services/`, `db/`), typed config, `9` passing `pytest` tests, TypeScript checks (`tsc -b`), structured logs, and Docker + Nginx setup (`proxy_buffering off` for streaming).
- **Skipped:** User login, OCR for scanned PDFs, database migrations (`alembic`), and running Docker locally (Docker Desktop wasn't installed on my Windows machine, so I tested live with local PostgreSQL 18, `.venv`, and Vite).

---

## 7. How I Used AI Tools
I used AI coding tools to speed up writing FastAPI routes, React components, and test cases, while I decided the overall flow, database tables, similarity threshold, and error handling.

To keep the code reliable, I locked the UI style upfront with `DESIGN.md`, kept backend logic in small separate files, and tested everything live—which helped me catch and fix the `gemini-2.5-flash` 404, local Postgres fallback, and mid-stream `503` retry edge cases.

- **Do's:** Test real user flows and failure cases live; review prompts, database queries, and retry logic carefully.
- **Don'ts:** Don't commit `.env` secrets, don't add heavy tools you can't debug, and don't ship without running tests.

---

## 8. With More Time
- Add a background upload queue with live progress updates for large PDFs.
- Combine keyword search with vector search and add OCR for scanned PDFs.
- Add a small evaluation script to check answer accuracy across sample documents.

---

## 9. Screenshots

### Empty State & Upload Workspace
![Hero Empty State](screenshots/01-hero-empty-state.png)

### Grounded Q&A with Inline Citations
![Summary with Citations](screenshots/02-q1-summary-citations.png)

### Source Inspector Drawer
![Source Inspector Drawer](screenshots/03-q2-source-inspector.png)

### Technical Experience Verification
![Experience Verification](screenshots/04-q3-experience-verification.png)

### Low-Similarity Guardrail Refusal
![Guardrail Refusal](screenshots/05-q4-guardrail-refusal.png)
