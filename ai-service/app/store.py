"""The service's own index, in a SQLite file (ai-service/data/index.db). Nothing here holds personal data."""
import json
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS documents (
  doc_key TEXT PRIMARY KEY,          -- e.g. fund-doc:12 or campaign-doc:4 (given by the backend)
  title TEXT NOT NULL,
  doc_type TEXT NOT NULL,
  published_date TEXT,
  owner_label TEXT,                  -- fund or campaign name, for citations
  sha256 TEXT NOT NULL,
  pages INTEGER NOT NULL,
  chunk_count INTEGER NOT NULL,
  injection_flags INTEGER NOT NULL DEFAULT 0,
  indexed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_key TEXT NOT NULL REFERENCES documents(doc_key) ON DELETE CASCADE,
  ord INTEGER NOT NULL,
  page INTEGER NOT NULL,
  heading TEXT,
  text TEXT NOT NULL,
  tokens TEXT NOT NULL               -- JSON list of index tokens
);
CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(doc_key);
"""


class Store:
    def __init__(self, path: Path):
        self.path = path
        self._lock = threading.Lock()
        with self.connect() as db:
            db.executescript(SCHEMA)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, check_same_thread=False)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        try:
            yield db
            db.commit()
        finally:
            db.close()

    def upsert_document(self, meta: dict, chunks: list[dict]) -> None:
        with self._lock, self.connect() as db:
            db.execute("DELETE FROM documents WHERE doc_key = ?", (meta["doc_key"],))
            db.execute(
                "INSERT INTO documents (doc_key, title, doc_type, published_date, owner_label, sha256, pages, chunk_count, injection_flags) VALUES (?,?,?,?,?,?,?,?,?)",
                (meta["doc_key"], meta["title"], meta["doc_type"], meta.get("published_date"), meta.get("owner_label"), meta["sha256"], meta["pages"], len(chunks), meta.get("injection_flags", 0)),
            )
            db.executemany(
                "INSERT INTO chunks (doc_key, ord, page, heading, text, tokens) VALUES (?,?,?,?,?,?)",
                [(meta["doc_key"], i, c["page"], c["heading"], c["text"], json.dumps(c["tokens"])) for i, c in enumerate(chunks)],
            )

    def delete_document(self, doc_key: str) -> bool:
        with self._lock, self.connect() as db:
            return db.execute("DELETE FROM documents WHERE doc_key = ?", (doc_key,)).rowcount > 0

    def documents(self) -> list[dict]:
        with self.connect() as db:
            return [dict(r) for r in db.execute("SELECT * FROM documents ORDER BY doc_key")]

    def document(self, doc_key: str) -> dict | None:
        with self.connect() as db:
            r = db.execute("SELECT * FROM documents WHERE doc_key = ?", (doc_key,)).fetchone()
            return dict(r) if r else None

    def all_chunks(self) -> list[dict]:
        with self.connect() as db:
            rows = db.execute(
                "SELECT c.id, c.doc_key, c.page, c.heading, c.text, c.tokens, d.title, d.doc_type, d.published_date, d.owner_label "
                "FROM chunks c JOIN documents d ON d.doc_key = c.doc_key ORDER BY c.doc_key, c.ord"
            ).fetchall()
            return [{**dict(r), "tokens": json.loads(r["tokens"])} for r in rows]
