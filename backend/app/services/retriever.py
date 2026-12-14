import math
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.database import is_pgvector_enabled
from app.db.models import Document, DocumentChunk


@dataclass(frozen=True)
class RetrievedChunk:
    index: int
    chunk_id: str
    document_id: str
    filename: str
    page_number: int
    score: float
    content: str

    @property
    def snippet(self) -> str:
        text = " ".join(self.content.split())
        return text if len(text) <= 220 else text[:217] + "..."

    def to_dict(self) -> dict:
        return {
            "index": self.index,
            "chunk_id": self.chunk_id,
            "document_id": self.document_id,
            "filename": self.filename,
            "page_number": self.page_number,
            "score": round(self.score, 4),
            "snippet": self.snippet,
            "content": self.content,
        }


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def retrieve_relevant_chunks(
    db: Session,
    query_vector: list[float],
    top_k: int = 5,
    similarity_threshold: float = 0.35,
    document_ids: list[str] | None = None,
) -> list[RetrievedChunk]:
    """Retrieves top-k chunks passing the similarity threshold using pgvector or Python fallback."""
    if is_pgvector_enabled():
        distance_expr = DocumentChunk.embedding.cosine_distance(query_vector)
        stmt = (
            select(DocumentChunk, Document.filename, distance_expr.label("distance"))
            .join(Document, DocumentChunk.document_id == Document.id)
            .where(Document.status == "ready")
        )
        if document_ids:
            stmt = stmt.where(DocumentChunk.document_id.in_(document_ids))
        stmt = stmt.order_by(distance_expr).limit(top_k)

        rows = db.execute(stmt).all()
        candidates = [
            (chunk, filename, max(0.0, 1.0 - float(distance)))
            for chunk, filename, distance in rows
        ]
    else:
        stmt = (
            select(DocumentChunk, Document.filename)
            .join(Document, DocumentChunk.document_id == Document.id)
            .where(Document.status == "ready")
        )
        if document_ids:
            stmt = stmt.where(DocumentChunk.document_id.in_(document_ids))

        rows = db.execute(stmt).all()
        scored = [
            (chunk, filename, cosine_similarity(query_vector, chunk.embedding))
            for chunk, filename in rows
        ]
        scored.sort(key=lambda item: item[2], reverse=True)
        candidates = scored[:top_k]

    passed = [item for item in candidates if item[2] >= similarity_threshold]
    return [
        RetrievedChunk(
            index=idx,
            chunk_id=chunk.id,
            document_id=chunk.document_id,
            filename=filename,
            page_number=chunk.page_number,
            score=score,
            content=chunk.content,
        )
        for idx, (chunk, filename, score) in enumerate(passed, start=1)
    ]
