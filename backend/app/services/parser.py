from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

from docx import Document as DocxDocument
from pypdf import PdfReader

SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md", ".docx"}


class DocumentParseError(ValueError):
    """Raised when an uploaded file is unsupported, corrupt, or has no extractable text."""


@dataclass(frozen=True)
class PageText:
    page_number: int
    text: str


def extract_pages(filename: str, raw_bytes: bytes) -> tuple[str, list[PageText]]:
    """Extracts clean page-indexed text from PDF, DOCX, TXT, or MD bytes."""
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise DocumentParseError(
            f"Unsupported file type '{ext}'. Allowed types: {', '.join(sorted(SUPPORTED_EXTENSIONS))}"
        )

    if not raw_bytes:
        raise DocumentParseError("Uploaded file is empty.")

    if ext == ".pdf":
        pages = _parse_pdf(raw_bytes)
    elif ext == ".docx":
        pages = _parse_docx(raw_bytes)
    else:
        pages = _parse_plain_text(raw_bytes)

    non_empty = [p for p in pages if p.text.strip()]
    if not non_empty:
        if ext == ".pdf":
            raise DocumentParseError(
                "No extractable text found in this PDF (it may be a scanned/image-only PDF without OCR)."
            )
        raise DocumentParseError("No readable text content found in the document.")

    return ext.lstrip("."), non_empty


def _parse_pdf(raw_bytes: bytes) -> list[PageText]:
    try:
        reader = PdfReader(BytesIO(raw_bytes))
    except Exception as exc:
        raise DocumentParseError(f"Failed to read PDF file: {exc}") from exc

    pages: list[PageText] = []
    for idx, page in enumerate(reader.pages, start=1):
        extracted = (page.extract_text() or "").strip()
        if extracted:
            pages.append(PageText(page_number=idx, text=extracted))
    return pages


def _parse_docx(raw_bytes: bytes) -> list[PageText]:
    try:
        doc = DocxDocument(BytesIO(raw_bytes))
    except Exception as exc:
        raise DocumentParseError(f"Failed to read DOCX file: {exc}") from exc

    paragraphs = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
    for table in doc.tables:
        for row in table.rows:
            row_cells = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
            if row_cells:
                paragraphs.append(" | ".join(row_cells))

    joined = "\n\n".join(paragraphs).strip()
    return [PageText(page_number=1, text=joined)] if joined else []


def _parse_plain_text(raw_bytes: bytes) -> list[PageText]:
    for encoding in ("utf-8", "utf-8-sig", "latin-1"):
        try:
            text = raw_bytes.decode(encoding).strip()
            return [PageText(page_number=1, text=text)] if text else []
        except UnicodeDecodeError:
            continue
    raise DocumentParseError("Could not decode text file as UTF-8 or Latin-1.")
