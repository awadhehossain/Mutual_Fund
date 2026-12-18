"""Splits page text into overlapping chunks of about 550 tokens (about 400 words, overlap about 75 words),
keeping the page number and the section heading on each chunk.

Chunk text keeps its line breaks, and heading lines start with the marker "§ ", so the answer composer
can tell which section each sentence comes from."""
from dataclasses import dataclass

import re

from .pdf import Page

FOOTER = re.compile(r"\bPage \d+ of \d+\s*$", re.I)

TARGET_WORDS = 400  # roughly 500-600 tokens of English text
OVERLAP_WORDS = 75  # roughly 100 tokens
MARK = "§ "


@dataclass
class Chunk:
    page: int
    heading: str | None
    text: str


def _lines(page: Page) -> list[tuple[str, bool]]:
    heads = {h for _, h in page.headings}
    out = []
    for raw in page.text.split("\n"):
        line = raw.strip()
        if line and not FOOTER.search(line):  # running footers repeat on every page
            out.append((line, line in heads))
    return out


def chunk_pages(pages: list[Page], target: int = TARGET_WORDS, overlap: int = OVERLAP_WORDS) -> list[Chunk]:
    chunks: list[Chunk] = []
    carry: str | None = None  # the last heading of the previous page: a section can run over a page break
    for page in pages:
        lines = []
        for line, is_head in _lines(page):
            words_in = line.split()
            if len(words_in) <= target // 2:
                lines.append((line, is_head))
            else:  # a very long line (no line breaks in the PDF): cut it into pieces
                for i in range(0, len(words_in), target // 2):
                    lines.append((" ".join(words_in[i : i + target // 2]), False))
        if not lines:
            continue
        counts = [len(l.split()) for l, _ in lines]
        start = 0
        while start < len(lines):
            words, end = 0, start
            while end < len(lines) and (words < target or end == start):
                words += counts[end]
                end += 1
            heading = carry
            for line, is_head in reversed(lines[: start + 1]):
                if is_head:
                    heading = line
                    break
            text = "\n".join(f"{MARK}{l}" if h else l for l, h in lines[start:end])
            chunks.append(Chunk(page=page.number, heading=heading, text=text))
            if end >= len(lines):
                for line, is_head in reversed(lines):
                    if is_head:
                        carry = line
                        break
                break
            # step back about `overlap` words for the next chunk
            back, nxt = 0, end
            while nxt > start + 1 and back < overlap:
                nxt -= 1
                back += counts[nxt]
            start = nxt
    return chunks


def segments(chunk_text: str, first_heading: str | None) -> list[tuple[str | None, str]]:
    """(heading, paragraph) pairs: lines are joined until the next heading line."""
    out, heading, buf = [], first_heading, []
    for line in chunk_text.split("\n"):
        if line.startswith(MARK):
            if buf:
                out.append((heading, " ".join(buf)))
                buf = []
            heading = line[len(MARK) :]
        else:
            buf.append(line)
    if buf:
        out.append((heading, " ".join(buf)))
    return out
