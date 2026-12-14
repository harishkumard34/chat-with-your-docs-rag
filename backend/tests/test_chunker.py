import pytest

from app.services.chunker import chunk_pages
from app.services.parser import PageText


def test_chunk_pages_preserves_page_numbers_and_overlap():
    text = ("Sentence one explains RAG pipelines. " * 25).strip()
    pages = [
        PageText(page_number=1, text=text),
        PageText(page_number=2, text="Second page summary about vector databases."),
    ]
    chunks = chunk_pages(pages, chunk_size=200, chunk_overlap=40)

    assert len(chunks) > 2
    assert chunks[0].chunk_index == 0
    assert chunks[0].page_number == 1
    assert chunks[-1].page_number == 2
    assert chunks[-1].content == "Second page summary about vector databases."
    assert [c.chunk_index for c in chunks] == list(range(len(chunks)))


def test_chunk_pages_rejects_invalid_overlap():
    with pytest.raises(ValueError):
        chunk_pages([PageText(page_number=1, text="hello")], chunk_size=100, chunk_overlap=100)
