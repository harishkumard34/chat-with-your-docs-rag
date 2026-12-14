import json
import time
from collections.abc import Iterator

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.database import get_db
from app.db.models import ChatMessage, ChatSession, Document
from app.schemas import ChatMessageOut, ChatRequest, ChatSessionOut
from app.services.gemini_client import get_gemini_client, is_transient_gemini_error
from app.services.observability import Timer, log_event
from app.services.rag import SYSTEM_PROMPT, build_rag_contents
from app.services.retriever import retrieve_relevant_chunks

router = APIRouter(prefix="/api", tags=["chat"])


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _cleanup_failed_user_turn(
    db: Session, user_msg: ChatMessage, session: ChatSession, is_new_session: bool
) -> None:
    db.delete(user_msg)
    if is_new_session:
        db.delete(session)
    db.commit()


@router.get("/sessions", response_model=list[ChatSessionOut])
def list_sessions(db: Session = Depends(get_db)):
    stmt = select(ChatSession).order_by(ChatSession.created_at.desc())
    return list(db.scalars(stmt).all())


@router.get("/sessions/{session_id}/messages", response_model=list[ChatMessageOut])
def get_session_messages(session_id: str, db: Session = Depends(get_db)):
    session = db.get(ChatSession, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found.")
    stmt = select(ChatMessage).where(ChatMessage.session_id == session_id).order_by(ChatMessage.created_at)
    return list(db.scalars(stmt).all())


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_session(session_id: str, db: Session = Depends(get_db)):
    session = db.get(ChatSession, session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found.")
    db.delete(session)
    db.commit()


@router.post("/chat/stream")
def stream_chat(payload: ChatRequest, db: Session = Depends(get_db)):
    settings = get_settings()
    total_timer = Timer()
    query = payload.query.strip()
    if not query:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Query cannot be empty.")

    ready_docs_count = db.query(Document).filter(Document.status == "ready").count()
    if ready_docs_count == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please upload at least one document before asking questions.",
        )

    is_new_session = payload.session_id is None
    if not is_new_session:
        session = db.get(ChatSession, payload.session_id)
        if not session:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found.")
    else:
        title = query if len(query) <= 60 else query[:57] + "..."
        session = ChatSession(title=title)
        db.add(session)
        db.flush()

    history_rows = list(
        db.scalars(
            select(ChatMessage)
            .where(ChatMessage.session_id == session.id)
            .order_by(ChatMessage.created_at)
        ).all()
    )
    history = [{"role": m.role, "content": m.content} for m in history_rows]

    user_msg = ChatMessage(session_id=session.id, role="user", content=query)
    db.add(user_msg)
    db.commit()
    db.refresh(session)

    def event_generator() -> Iterator[str]:
        retrieval_timer = Timer()
        try:
            gemini = get_gemini_client()
            query_vector = gemini.embed_query(query)
        except Exception as exc:
            log_event("chat_embed_error", session_id=session.id, error=str(exc))
            _cleanup_failed_user_turn(db, user_msg, session, is_new_session)
            yield _sse("error", {"detail": f"Embedding error: {exc}"})
            return

        chunks = retrieve_relevant_chunks(
            db=db,
            query_vector=query_vector,
            top_k=settings.top_k,
            similarity_threshold=settings.similarity_threshold,
            document_ids=payload.document_ids,
        )
        retrieval_ms = retrieval_timer.elapsed_ms()
        sources_payload = [c.to_dict() for c in chunks]
        yield _sse("sources", {"session_id": session.id, "sources": sources_payload})

        if not chunks:
            refusal = (
                "I couldn't find sufficiently relevant information in the selected documents "
                "to answer that question reliably. Try rephrasing your question or selecting "
                "additional documents."
            )
            yield _sse("token", {"text": refusal})
            metrics = {
                "retrieval_ms": retrieval_ms,
                "llm_ms": 0,
                "total_ms": total_timer.elapsed_ms(),
                "chunks_used": 0,
                "guardrail_triggered": "low_similarity_refusal",
            }
            assistant_msg = ChatMessage(
                session_id=session.id,
                role="assistant",
                content=refusal,
                citations_json=[],
                metrics_json=metrics,
            )
            db.add(assistant_msg)
            db.commit()
            db.refresh(assistant_msg)
            log_event("chat_refusal", session_id=session.id, retrieval_ms=retrieval_ms)
            yield _sse("done", {"session_id": session.id, "message_id": assistant_msg.id, "metrics": metrics})
            return

        llm_timer = Timer()
        contents = build_rag_contents(
            query=query,
            chunks=chunks,
            history=history,
            max_history_turns=settings.max_history_turns,
        )
        full_answer_parts: list[str] = []
        last_exc: Exception | None = None
        for attempt in range(3):
            try:
                for token in gemini.stream_chat(system_instruction=SYSTEM_PROMPT, contents=contents):
                    full_answer_parts.append(token)
                    yield _sse("token", {"text": token})
                last_exc = None
                break
            except Exception as exc:
                last_exc = exc
                if attempt < 2 and is_transient_gemini_error(exc):
                    log_event("chat_llm_retry", session_id=session.id, attempt=attempt + 1, error=str(exc))
                    if full_answer_parts:
                        full_answer_parts.clear()
                        yield _sse("reset", {"text": ""})
                    time.sleep(1.5 * (attempt + 1))
                    continue
                break

        if last_exc is not None:
            log_event("chat_llm_error", session_id=session.id, error=str(last_exc))
            _cleanup_failed_user_turn(db, user_msg, session, is_new_session)
            yield _sse("error", {"detail": f"Gemini generation error: {last_exc}"})
            return

        llm_ms = llm_timer.elapsed_ms()
        full_answer = "".join(full_answer_parts).strip()
        metrics = {
            "retrieval_ms": retrieval_ms,
            "llm_ms": llm_ms,
            "total_ms": total_timer.elapsed_ms(),
            "chunks_used": len(chunks),
            "top_score": round(chunks[0].score, 4),
        }
        assistant_msg = ChatMessage(
            session_id=session.id,
            role="assistant",
            content=full_answer,
            citations_json=sources_payload,
            metrics_json=metrics,
        )
        db.add(assistant_msg)
        db.commit()
        db.refresh(assistant_msg)

        log_event(
            "chat_completed",
            session_id=session.id,
            message_id=assistant_msg.id,
            **metrics,
        )
        yield _sse("done", {"session_id": session.id, "message_id": assistant_msg.id, "metrics": metrics})

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
