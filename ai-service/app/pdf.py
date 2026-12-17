"""PDF text extraction with PyMuPDF, page by page, keeping a guess at each page's section headings."""
import re
from dataclasses import dataclass

import pymupdf

MAX_PAGES = 200
HEADING = re.compile(r"^(\d{1,2}[.)]\s+)?[A-Z\u0980-\u09FF][^.!?]{1,70}$")


@dataclass
class Page:
    number: int  # 1-based
    text: str
    headings: list[tuple[int, str]]  # (character offset, heading text)


def extract_pages(data: bytes) -> list[Page]:
    """Raises ValueError for anything that isn't a readable PDF."""
    if not data.startswith(b"%PDF-"):
        raise ValueError("Not a PDF file.")
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:  # PyMuPDF raises several types for broken files
        raise ValueError(f"The PDF could not be read: {exc}") from exc
    if doc.needs_pass:
        raise ValueError("The PDF is password-protected.")
    pages = []
    for i, page in enumerate(doc):
        if i >= MAX_PAGES:
            break
        text = page.get_text("text") or ""
        text = text.replace("\u00ad", "").replace("\r", "")
        headings, offset = [], 0
        for line in text.split("\n"):
            stripped = line.strip()
            # Short lines without a full stop, starting with a number or a capital, read as headings.
            if 3 <= len(stripped) <= 72 and HEADING.match(stripped) and not stripped.endswith(","):
                headings.append((offset, stripped))
            offset += len(line) + 1
        pages.append(Page(number=i + 1, text=text, headings=headings))
    doc.close()
    if not any(p.text.strip() for p in pages):
        raise ValueError("The PDF has no extractable text (it may be a scanned image).")
    return pages
