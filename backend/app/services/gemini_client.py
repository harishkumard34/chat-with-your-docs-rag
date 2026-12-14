import time
from collections.abc import Iterator
from typing import Any

from google import genai
from google.genai import types

from app.config import get_settings


def is_transient_gemini_error(exc: Exception) -> bool:
    msg = str(exc).upper()
    return any(code in msg for code in ("503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED"))


class GeminiClient:
    """Thin wrapper over the official google-genai SDK for embeddings and streaming chat."""

    def __init__(self, api_key: str | None = None) -> None:
        settings = get_settings()
        key = api_key or settings.gemini_api_key
        if not key or key == "your_gemini_api_key_here":
            raise ValueError("GEMINI_API_KEY is not configured. Set it in .env before making AI calls.")
        self._client = genai.Client(api_key=key)
        self._chat_model = settings.gemini_chat_model
        self._embed_model = settings.gemini_embed_model
        self._embed_dim = settings.embedding_dim

    def embed_texts(
        self,
        texts: list[str],
        task_type: str = "RETRIEVAL_DOCUMENT",
        batch_size: int = 50,
    ) -> list[list[float]]:
        if not texts:
            return []
        vectors: list[list[float]] = []
        config = types.EmbedContentConfig(
            task_type=task_type,
            output_dimensionality=self._embed_dim,
        )
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            response = None
            for attempt in range(3):
                try:
                    response = self._client.models.embed_content(
                        model=self._embed_model,
                        contents=batch,
                        config=config,
                    )
                    break
                except Exception as exc:
                    if attempt < 2 and is_transient_gemini_error(exc):
                        time.sleep(1.5 * (attempt + 1))
                        continue
                    raise
            if not response or not response.embeddings:
                raise RuntimeError("Gemini embed_content returned empty embeddings.")
            for emb in response.embeddings:
                vectors.append(list(emb.values or []))
        return vectors

    def embed_query(self, query: str) -> list[float]:
        result = self.embed_texts([query], task_type="RETRIEVAL_QUERY", batch_size=1)
        return result[0]

    def stream_chat(
        self,
        system_instruction: str,
        contents: list[dict[str, Any]],
        temperature: float = 0.2,
    ) -> Iterator[str]:
        config = types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=temperature,
        )
        for chunk in self._client.models.generate_content_stream(
            model=self._chat_model,
            contents=contents,
            config=config,
        ):
            if chunk.text:
                yield chunk.text


_gemini_client: GeminiClient | None = None


def get_gemini_client() -> GeminiClient:
    global _gemini_client
    if _gemini_client is None:
        _gemini_client = GeminiClient()
    return _gemini_client
