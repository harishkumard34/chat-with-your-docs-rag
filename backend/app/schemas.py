from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class DocumentOut(BaseModel):
    id: str
    filename: str
    file_type: str
    file_size: int
    page_count: int
    chunk_count: int
    status: str
    error_message: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class CitationOut(BaseModel):
    index: int
    chunk_id: str
    document_id: str
    filename: str
    page_number: int
    score: float
    snippet: str
    content: str


class ChatRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=4000)
    session_id: str | None = None
    document_ids: list[str] | None = None


class ChatMessageOut(BaseModel):
    id: str
    role: str
    content: str
    citations_json: list[dict[str, Any]] | None = None
    metrics_json: dict[str, Any] | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ChatSessionOut(BaseModel):
    id: str
    title: str
    created_at: datetime

    model_config = {"from_attributes": True}
