from collections.abc import Generator
from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings
from app.services.observability import log_event


class Base(DeclarativeBase):
    pass


_engine = None
_SessionLocal = None
_pgvector_enabled: bool | None = None


def _normalize_database_url(url: str) -> str:
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def get_engine():
    global _engine
    if _engine is None:
        settings = get_settings()
        db_url = _normalize_database_url(settings.database_url)
        connect_args = {}
        if db_url.startswith("sqlite"):
            connect_args["check_same_thread"] = False
        _engine = create_engine(
            db_url,
            pool_pre_ping=True,
            connect_args=connect_args,
        )
    return _engine


def get_session_factory():
    global _SessionLocal
    if _SessionLocal is None:
        _SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=get_engine())
    return _SessionLocal


def is_pgvector_enabled() -> bool:
    global _pgvector_enabled
    if _pgvector_enabled is not None:
        return _pgvector_enabled

    engine = get_engine()
    if engine.dialect.name != "postgresql":
        _pgvector_enabled = False
        return False

    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        _pgvector_enabled = True
        log_event("db_pgvector_enabled", status="ok")
    except Exception as exc:
        _pgvector_enabled = False
        log_event("db_pgvector_fallback", reason=str(exc))
    return _pgvector_enabled


def init_db() -> None:
    from app.db import models  # noqa: F401

    engine = get_engine()
    pgvec = is_pgvector_enabled()
    Base.metadata.create_all(bind=engine)

    if pgvec:
        try:
            with engine.begin() as conn:
                conn.execute(
                    text(
                        "CREATE INDEX IF NOT EXISTS ix_document_chunks_embedding_hnsw "
                        "ON document_chunks USING hnsw (embedding vector_cosine_ops)"
                    )
                )
        except Exception as exc:
            log_event("db_hnsw_index_skipped", reason=str(exc))


def get_db() -> Generator[Session, None, None]:
    SessionLocal = get_session_factory()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
