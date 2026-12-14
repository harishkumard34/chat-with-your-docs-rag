# DocPulse — Chat With Your Docs (AI FDE Assignment)

DocPulse is a full-stack, citation-backed conversational AI assistant for querying uploaded documents (`PDF`, `DOCX`, `TXT`, `MD`) using Retrieval-Augmented Generation (RAG).

---

## 1. Quick Setup Instructions

### Prerequisites
- Python 3.11+ (`py` / `python`)
- Node.js 20+ & npm
- PostgreSQL 16+ (with `pgvector` extension recommended; falls back gracefully to PostgreSQL JSON vector storage if `pgvector` is not installed locally)
- Google Gemini API Key

### Option A: Docker Compose (Recommended)
1. Copy `.env.example` to `.env` and add your `GEMINI_API_KEY`.
2. Start PostgreSQL (`pgvector/pgvector:pg16`), FastAPI backend, and React/Nginx frontend:
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost:3000`.

### Option B: Local Development
1. Copy `.env.example` to `.env` and update `GEMINI_API_KEY` and `DATABASE_URL` with your PostgreSQL credentials (make sure database `doc_chat_rag` exists).
2. Start the FastAPI backend:
   ```bash
   cd backend
   .venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
   ```
3. Start the React frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. Open `http://localhost:5173`.

---

## 2. Architecture Overview

```mermaid
flowchart LR
    U["React UI (Vite + Tailwind)"] -->|"Multipart Upload"| API["FastAPI Backend"]
    U -->|"SSE Stream /api/chat/stream"| API
    API -->|"Extract Text (PyPDF / DOCX)"| CH["Recursive Chunker (800c / 150 overlap)"]
    CH -->|"gemini-embedding-001 (1536d)"| GEM["Gemini API"]
    CH -->|"Store Chunks + Vectors"| DB["PostgreSQL + pgvector"]
    API -->|"Cosine Similarity + Threshold >= 0.35"| DB
    API -->|"Grounded Prompt + Top-K + History"| GEM
```

---

## 3. RAG / LLM Approach & Decisions

- **LLM & Embedding Selection:**
  - **Chat Model:** `gemini-3.5-flash-lite` via the official `google-genai` SDK — low latency for SSE streaming and strong instruction-following for inline `[1]` citation grounding.
  - **Embedding Model:** `gemini-embedding-001` configured with `output_dimensionality=1536` (`RETRIEVAL_DOCUMENT` for chunks, `RETRIEVAL_QUERY` for queries) so vectors fit comfortably under `pgvector` HNSW's 2000-dimension limit while keeping high semantic fidelity.
- **Vector Database (`PostgreSQL + pgvector`):**
  - Chosen over a separate vector DB (e.g., Qdrant/Pinecone) to keep relational metadata (`documents`, `chat_sessions`, `chat_messages`) and vector embeddings (`document_chunks`) in a single ACID-compliant database.
  - Uses an `AdaptiveEmbeddingType` SQLAlchemy decorator that creates native `VECTOR(1536)` + HNSW cosine index when `pgvector` is installed, and falls back to PostgreSQL `JSON` + exact cosine scoring if `pgvector` is absent on a local dev machine.
- **Orchestration Framework:**
  - Built directly on the `google-genai` SDK instead of LangChain/LlamaIndex to avoid abstraction bloat and maintain full control over prompt formatting, SSE streaming events (`sources` -> `token` -> `done`), and latency tracing.
- **Chunking & Retrieval:**
  - Page-aware extraction preserves `page_number` per chunk.
  - Recursive boundary-aware splitting (`800` chars, `150` overlap) avoids mid-sentence cuts.
  - Supports document-scoped filtering (`document_ids`) and Top-K retrieval (`k=5`).
- **Guardrails & Quality Controls:**
  - **File Validation:** Extension allowlist, 20 MB cap, SHA-256 duplicate prevention, and scanned/empty PDF detection.
  - **Similarity Refusal Gate:** If no chunk meets `SIMILARITY_THRESHOLD` (`0.35`), the system refuses without calling the LLM, eliminating unsupported hallucinations and saving tokens.
  - **Prompt Injection Defense:** System prompt explicitly treats document chunks as untrusted data and instructs the model to ignore embedded directives.
- **Observability:**
  - Structured JSON logs with per-request `X-Request-ID`, `retrieval_ms`, `llm_ms`, `total_ms`, and `top_score`. Metrics are also surfaced in the UI Source Inspector drawer.

---

## 4. Productionizing & Scaling on a Hyperscaler (AWS / GCP / Cloudflare)

To scale DocPulse for real production traffic:
1. **Object Storage & Async Ingestion:** Store raw uploaded files in S3 / GCS rather than processing synchronously inside the HTTP request. Push upload jobs onto SQS / Cloud Tasks / Pub/Sub consumed by background workers so large PDFs never block API threads.
2. **Managed Database & Caching:** Run managed PostgreSQL with `pgvector` (AWS RDS / Cloud SQL / Neon) with read replicas, plus Redis for rate-limiting and semantic query caching.
3. **Hybrid Retrieval & Reranking:** Combine `pgvector` dense similarity with PostgreSQL full-text search (`tsvector` BM25-style ranking via Reciprocal Rank Fusion) and add a cross-encoder reranker for precision on exact acronyms/IDs.
4. **Security & Multi-Tenancy:** Add JWT/OAuth authentication, row-level tenant isolation on `documents` and `document_chunks`, and KMS-managed secrets.
5. **Evaluation & Tracing:** Add automated RAG evaluation (faithfulness, context precision) in CI using a golden Q&A dataset, and export OpenTelemetry traces to Cloud Trace / Langfuse.

---

## 5. Engineering Standards Followed & Trade-offs

- **Followed:** Clean layered architecture (`api/` -> `services/` -> `db/`), strict Pydantic validation & typed settings, unit + mocked integration tests (`pytest`), TypeScript strict mode, containerization (`Dockerfile` + `docker-compose.yml`), structured JSON observability.
- **Intentionally Skipped (Scope Trade-offs):**
  - *User Authentication / Multi-Tenancy:* Kept single-workspace to focus on RAG quality within assignment time.
  - *OCR for Scanned PDFs:* Handled gracefully with explicit error detection rather than pulling in heavy Tesseract/vision pipelines.
  - *Database Migrations (Alembic):* Used SQLAlchemy `create_all` + idempotent index creation for fast setup; production should use Alembic migrations.

---

## 6. How I Used AI Tools in Development

- **Workflow & Review:** Used AI coding assistants to accelerate FastAPI endpoint scaffolding, React/Tailwind UI implementation (grounded in `DESIGN.md`), and unit test drafting while keeping architecture, database schema, and RAG guardrails human-directed.
- **Repeatability & Maintainability:** Enforced a strict `DESIGN.md` visual contract, typed Pydantic settings, modular service boundaries (`parser`, `chunker`, `retriever`, `rag`), and automated `pytest` + TypeScript checks after every change.
- **Do's & Don'ts:**
  - **Do:** Define schemas, API contracts, and failure/refusal rules upfront; review generated SQL/prompts line by line; verify every change with tests and live runs.
  - **Don't:** Blindly accept heavy framework abstractions, generic UI layouts, or unverified claims; never commit secrets (`.env`).

---

## 7. What I Would Do Differently With More Time

- Add an asynchronous background ingestion queue (e.g., Celery / Cloud Tasks) with live SSE upload progress.
- Add hybrid retrieval (PostgreSQL `tsvector` keyword search + `pgvector` semantic search via Reciprocal Rank Fusion) and cross-encoder reranking.
- Add an automated RAG evaluation suite (faithfulness and citation accuracy across golden Q&A pairs).
