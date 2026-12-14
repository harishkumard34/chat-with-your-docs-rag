from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.main import create_app


class FakeGeminiClient:
    def embed_texts(self, texts, task_type="RETRIEVAL_DOCUMENT", batch_size=50):
        vectors = []
        for t in texts:
            if "pgvector" in t.lower() or "postgresql" in t.lower():
                vectors.append([1.0, 0.0, 0.0, 0.0])
            else:
                vectors.append([0.0, 1.0, 0.0, 0.0])
        return vectors

    def embed_query(self, query):
        if "pgvector" in query.lower() or "database" in query.lower():
            return [1.0, 0.0, 0.0, 0.0]
        return [0.0, 0.0, 1.0, 0.0]

    def stream_chat(self, system_instruction, contents, temperature=0.2):
        yield "DocPulse uses PostgreSQL with pgvector [1]."


def _create_test_client(monkeypatch):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    fake_gemini = FakeGeminiClient()
    monkeypatch.setattr("app.api.documents.get_gemini_client", lambda: fake_gemini)
    monkeypatch.setattr("app.api.chat.get_gemini_client", lambda: fake_gemini)
    monkeypatch.setattr("app.main.init_db", lambda: None)

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


def test_upload_list_chat_and_refusal_guardrail(monkeypatch):
    client = _create_test_client(monkeypatch)

    # 1. Upload document
    upload_res = client.post(
        "/api/documents/upload",
        files={"file": ("architecture.txt", b"DocPulse stores embeddings in PostgreSQL with pgvector.", "text/plain")},
    )
    assert upload_res.status_code == 201
    doc_data = upload_res.json()
    assert doc_data["filename"] == "architecture.txt"
    assert doc_data["chunk_count"] == 1

    # 2. Duplicate upload rejected
    dup_res = client.post(
        "/api/documents/upload",
        files={"file": ("architecture.txt", b"DocPulse stores embeddings in PostgreSQL with pgvector.", "text/plain")},
    )
    assert dup_res.status_code == 409

    # 3. Grounded RAG streaming chat succeeds with citation
    chat_res = client.post("/api/chat/stream", json={"query": "Which database does pgvector use?"})
    assert chat_res.status_code == 200
    assert "event: sources" in chat_res.text
    assert "DocPulse uses PostgreSQL with pgvector [1]." in chat_res.text

    # 4. Low-similarity guardrail triggers refusal without calling LLM
    refusal_res = client.post("/api/chat/stream", json={"query": "Who won the 1998 world cup?"})
    assert refusal_res.status_code == 200
    assert "low_similarity_refusal" in refusal_res.text

    # 5. Delete document cleans up
    del_res = client.delete(f"/api/documents/{doc_data['id']}")
    assert del_res.status_code == 204
    assert client.get("/api/documents").json() == []
