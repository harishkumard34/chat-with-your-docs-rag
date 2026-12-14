import hashlib
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.database import get_db
from app.db.models import Document, DocumentChunk
from app.schemas import DocumentOut
from app.services.chunker import chunk_pages
from app.services.gemini_client import get_gemini_client
from app.services.observability import Timer, log_event
from app.services.parser import DocumentParseError, extract_pages

router = APIRouter(prefix="/api/documents", tags=["documents"])


@router.get("", response_model=list[DocumentOut])
def list_documents(db: Session = Depends(get_db)):
    stmt = select(Document).order_by(Document.created_at.desc())
    return list(db.scalars(stmt).all())


@router.post("/upload", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    timer = Timer()
    filename = Path(file.filename or "untitled").name
    raw_bytes = await file.read()

    max_bytes = settings.max_file_size_mb * 1024 * 1024
    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {settings.max_file_size_mb} MB limit.",
        )

    file_hash = hashlib.sha256(raw_bytes).hexdigest()
    existing = db.scalar(select(Document).where(Document.file_hash == file_hash))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate file detected: '{existing.filename}' is already uploaded.",
        )

    try:
        file_type, pages = extract_pages(filename, raw_bytes)
    except DocumentParseError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    chunks = chunk_pages(
        pages,
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
    )
    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Document did not produce any text chunks.",
        )

    try:
        gemini = get_gemini_client()
        vectors = gemini.embed_texts([c.content for c in chunks], task_type="RETRIEVAL_DOCUMENT")
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except Exception as exc:
        log_event("document_embed_failed", filename=filename, error=str(exc))
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to generate embeddings via Gemini API: {exc}",
        ) from exc

    doc = Document(
        filename=filename,
        file_hash=file_hash,
        file_type=file_type,
        file_size=len(raw_bytes),
        page_count=len(pages),
        chunk_count=len(chunks),
        status="ready",
    )
    db.add(doc)
    db.flush()

    db.add_all(
        [
            DocumentChunk(
                document_id=doc.id,
                chunk_index=chunk.chunk_index,
                page_number=chunk.page_number,
                content=chunk.content,
                char_count=len(chunk.content),
                embedding=vector,
            )
            for chunk, vector in zip(chunks, vectors)
        ]
    )
    db.commit()
    db.refresh(doc)

    log_event(
        "document_ingested",
        document_id=doc.id,
        filename=doc.filename,
        pages=doc.page_count,
        chunks=doc.chunk_count,
        latency_ms=timer.elapsed_ms(),
    )
    return doc


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(doc_id: str, db: Session = Depends(get_db)):
    doc = db.get(Document, doc_id)
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    filename = doc.filename
    db.delete(doc)
    db.commit()
    log_event("document_deleted", document_id=doc_id, filename=filename)
