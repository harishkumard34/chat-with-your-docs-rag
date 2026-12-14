from io import BytesIO

import pytest
from docx import Document as DocxDocument

from app.services.parser import DocumentParseError, extract_pages


def test_extract_pages_markdown_and_text():
    ftype, pages = extract_pages("notes.md", b"# Title\n\nFastAPI + pgvector guide.")
    assert ftype == "md"
    assert len(pages) == 1
    assert pages[0].page_number == 1
    assert "pgvector" in pages[0].text


def test_extract_pages_docx():
    doc = DocxDocument()
    doc.add_paragraph("Quarterly Revenue Report")
    doc.add_paragraph("Growth reached 24% YoY.")
    buf = BytesIO()
    doc.save(buf)

    ftype, pages = extract_pages("report.docx", buf.getvalue())
    assert ftype == "docx"
    assert len(pages) == 1
    assert "24% YoY" in pages[0].text


def test_extract_pages_rejects_unsupported_extension():
    with pytest.raises(DocumentParseError, match="Unsupported file type"):
        extract_pages("archive.zip", b"1234")


def test_extract_pages_rejects_empty_file():
    with pytest.raises(DocumentParseError, match="empty"):
        extract_pages("empty.txt", b"")
