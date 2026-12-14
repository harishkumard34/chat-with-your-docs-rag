from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api import chat, documents
from app.config import get_settings
from app.db.database import get_engine, init_db, is_pgvector_enabled
from app.services.observability import Timer, log_event, new_request_id, request_id_ctx


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        init_db()
        log_event("app_startup", db="connected", pgvector=is_pgvector_enabled())
    except Exception as exc:
        log_event("app_startup_db_warning", error=str(exc))
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title=settings.app_name, version="1.0.0", lifespan=lifespan)

    origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_context_middleware(request: Request, call_next):
        req_id = request.headers.get("X-Request-ID") or new_request_id()
        token = request_id_ctx.set(req_id)
        timer = Timer()
        try:
            response = await call_next(request)
            response.headers["X-Request-ID"] = req_id
            log_event(
                "http_request",
                method=request.method,
                path=request.url.path,
                status_code=response.status_code,
                latency_ms=timer.elapsed_ms(),
            )
            return response
        finally:
            request_id_ctx.reset(token)

    @app.get("/api/health")
    def health_check():
        db_ok = False
        pgvec = False
        try:
            with get_engine().connect() as conn:
                conn.execute(text("SELECT 1"))
            db_ok = True
            pgvec = is_pgvector_enabled()
        except Exception as exc:
            log_event("health_db_error", error=str(exc))
        return {
            "status": "ok" if db_ok else "degraded",
            "database": "connected" if db_ok else "unreachable",
            "pgvector": pgvec,
            "chat_model": settings.gemini_chat_model,
            "embed_model": settings.gemini_embed_model,
        }

    app.include_router(documents.router)
    app.include_router(chat.router)
    return app


app = create_app()
