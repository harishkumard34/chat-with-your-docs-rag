from dataclasses import dataclass

from app.services.parser import PageText


@dataclass(frozen=True)
class TextChunk:
    chunk_index: int
    page_number: int
    content: str


def chunk_pages(
    pages: list[PageText],
    chunk_size: int = 800,
    chunk_overlap: int = 150,
) -> list[TextChunk]:
    """Splits page-indexed text into overlapping chunks while preserving natural boundaries."""
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive")
    if chunk_overlap < 0 or chunk_overlap >= chunk_size:
        raise ValueError("chunk_overlap must be >= 0 and smaller than chunk_size")

    chunks: list[TextChunk] = []
    running_index = 0

    for page in pages:
        cleaned = _normalize_whitespace(page.text)
        if not cleaned:
            continue
        for piece in _split_text(cleaned, chunk_size, chunk_overlap):
            chunks.append(
                TextChunk(
                    chunk_index=running_index,
                    page_number=page.page_number,
                    content=piece,
                )
            )
            running_index += 1

    return chunks


def _normalize_whitespace(text: str) -> str:
    lines = [line.strip() for line in text.splitlines()]
    collapsed: list[str] = []
    blank_seen = False
    for line in lines:
        if not line:
            if not blank_seen and collapsed:
                collapsed.append("")
            blank_seen = True
        else:
            collapsed.append(line)
            blank_seen = False
    return "\n".join(collapsed).strip()


def _split_text(text: str, chunk_size: int, chunk_overlap: int) -> list[str]:
    if len(text) <= chunk_size:
        return [text]

    pieces: list[str] = []
    start = 0
    text_len = len(text)

    while start < text_len:
        end = min(start + chunk_size, text_len)
        if end < text_len:
            split_at = _find_boundary(text, start, end)
            if split_at > start:
                end = split_at

        piece = text[start:end].strip()
        if piece:
            pieces.append(piece)

        if end >= text_len:
            break

        next_start = max(end - chunk_overlap, start + 1)
        # Snap overlap start forward to a clean word boundary when possible.
        if next_start > 0 and next_start < text_len and not text[next_start - 1].isspace():
            space_idx = text.find(" ", next_start, end)
            if space_idx != -1:
                next_start = space_idx + 1
        start = next_start

    return pieces


def _find_boundary(text: str, start: int, end: int) -> int:
    min_cut = start + (end - start) // 2
    for sep in ("\n\n", "\n", ". ", "? ", "! ", "; ", " "):
        idx = text.rfind(sep, min_cut, end)
        if idx != -1:
            return idx + len(sep)
    return end
