"""Keyword retrieval with BM25 over the chunks the caller is allowed to see.

A multilingual embedding model (as the brief suggests) would need a large download and a GPU-friendly
machine; BM25 runs anywhere, and Bangla questions are expanded with English terms (lang.BN_TO_EN).
The Retriever interface is small, so an embedding retriever can replace it later."""
import math
import threading
from collections import Counter
from dataclasses import dataclass

from . import lang


@dataclass
class Hit:
    chunk: dict
    score: float
    matched: set


class Retriever:
    def __init__(self, k1: float = 1.4, b: float = 0.7):
        self.k1, self.b = k1, b
        self._lock = threading.Lock()
        self.chunks: list[dict] = []
        self.df: Counter = Counter()
        self.avg_len = 1.0

    def rebuild(self, chunks: list[dict]) -> None:
        df: Counter = Counter()
        for c in chunks:
            c["tf"] = Counter(c["tokens"])
            df.update(set(c["tokens"]))
        with self._lock:
            self.chunks = chunks
            self.df = df
            self.avg_len = (sum(len(c["tokens"]) for c in chunks) / len(chunks)) if chunks else 1.0

    def idf(self, term: str) -> float:
        n = len(self.chunks) or 1
        df = self.df.get(term, 0)
        return math.log(1 + (n - df + 0.5) / (df + 0.5))

    def search(self, question: str, allowed: set[str] | None, k: int = 6) -> tuple[list[Hit], list[str]]:
        """Returns the top hits among allowed documents (None = none allowed) and the query terms used."""
        terms = lang.expand_query(question)
        if not terms or not allowed:
            return [], terms
        with self._lock:
            pool = [c for c in self.chunks if c["doc_key"] in allowed]
        hits = []
        for c in pool:
            dl = len(c["tokens"]) or 1
            score, matched = 0.0, set()
            for t in terms:
                f = c["tf"].get(t, 0)
                if not f:
                    continue
                matched.add(t)
                score += self.idf(t) * (f * (self.k1 + 1)) / (f + self.k1 * (1 - self.b + self.b * dl / self.avg_len))
            if score > 0:
                hits.append(Hit(chunk=c, score=round(score, 4), matched=matched))
        hits.sort(key=lambda h: h.score, reverse=True)
        return hits[:k], terms
