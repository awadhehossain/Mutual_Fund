"""The question-to-answer pipeline: guardrails, retrieval, composer or LLM, post-check, log line."""
import json
import logging
import re
import time

from . import composer, glossary, guardrails, lang
from .composer import Answer
from .llm import PROMPT_VERSION, LlmClient, LlmError, build_user_message
from .retrieval import Retriever

log = logging.getLogger("fundbridge.ai")


def _llm_answer(llm: LlmClient, language: str, question: str, hits, req: dict) -> tuple[dict, dict]:
    passages = []
    for i, h in enumerate(hits, start=1):
        c = h.chunk
        text = "\n".join(line.removeprefix("§ ") for line in c["text"].split("\n"))
        passages.append({"n": i, "title": c["title"], "owner": c.get("owner_label"), "page": c["page"], "published": c.get("published_date"), "text": text, "doc_key": c["doc_key"], "chunk_id": c["id"]})
    result = llm.complete(build_user_message(question, passages, req.get("fund_data"), req.get("portfolio"), req.get("history") or []))
    cant = lang.phrase("cant_determine", language)
    ids = guardrails.cited_ids(result.text)
    extra = {"D1": bool(req.get("fund_data")), "P1": bool(req.get("portfolio"))}
    cites_data = any(re.search(rf"\[{k}\]", result.text) for k, ok in extra.items() if ok)
    ok = cant.lower() in result.text.lower() or (ids and all(1 <= i <= len(passages) for i in ids)) or (cites_data and not ids)
    meta = {"tokens_in": result.tokens_in, "tokens_out": result.tokens_out, "llm_latency_ms": result.latency_ms}
    if not ok or guardrails.looks_like_injection(result.text):
        a = composer.abstained(language, question)
        meta["post_check_failed"] = True
        return a.to_dict(), meta
    # Turn [S2] into numbered sources the app can show.
    used = sorted(ids)
    number = {sid: n for n, sid in enumerate(used, start=1)}
    sources = [{"n": number[sid], "kind": "document", **{k: passages[sid - 1][k] for k in ("title", "owner", "page", "published", "doc_key", "chunk_id")}} for sid in used]
    text = guardrails.CITE.sub(lambda m: f"[{number.get(int(m.group(1)), '?')}]", result.text)
    data_sources = []
    if extra["D1"] and "[D1]" in text:
        data_sources.append({"n": len(sources) + len(data_sources) + 1, "kind": "fund_data", "title": req["fund_data"].get("name"), "published": req["fund_data"].get("asOf")})
        text = text.replace("[D1]", f"[{data_sources[-1]['n']}]")
    if extra["P1"] and "[P1]" in text:
        data_sources.append({"n": len(sources) + len(data_sources) + 1, "kind": "portfolio", "title": "Your simulated portfolio", "published": req["portfolio"].get("asOf")})
        text = text.replace("[P1]", f"[{data_sources[-1]['n']}]")
    a = Answer(language=language, kind="llm", short="", sources=sources + data_sources)
    d = a.to_dict()
    disclaimer = lang.phrase("disclaimer", language)
    if disclaimer.split(",")[0].lower() not in text.lower():
        text = f"{text}\n\n{disclaimer}"
    d.update({"kind": "llm", "shortAnswer": None, "bullets": [], "text": text})
    meta["chunk_ids"] = [passages[s - 1]["chunk_id"] for s in used]
    return d, meta


def answer(question: str, req: dict, retriever: Retriever, llm: LlmClient, top_k: int) -> dict:
    started = time.monotonic()
    language = lang.detect_language(question)
    allowed = set(req.get("allowed_doc_keys") or [])
    meta = {"provider": llm.provider if llm.enabled else "none", "model": llm.model if llm.enabled else "composer", "prompt_version": PROMPT_VERSION}

    if guardrails.is_advice_request(question):
        result, path = composer.declined(language).to_dict(), "declined"
    else:
        hits, _ = retriever.search(question, allowed, k=top_k)
        path = "composer"
        result = None
        if llm.enabled and (hits or req.get("fund_data") or req.get("portfolio")):
            try:
                result, extra = _llm_answer(llm, language, question, hits, req)
                meta.update(extra)
                path = "llm"
            except LlmError as exc:
                meta["llm_error"] = str(exc)
                result = None
        if result is None:
            keys = glossary.lookup(question)
            # "What is NAV?" is general education; "What is this fund's NAV?" is about the data.
            specific = re.search(r"\b(this|its|it's|their|current|latest|my)\b|এই|এটির|আমার", question, re.I)
            general = bool(keys) and not specific
            a = None
            if req.get("portfolio") is not None and not general:
                a = composer.portfolio_answer(language, req["portfolio"])
            elif general:
                a = composer.glossary_answer(language, keys)
            else:
                if req.get("fund_data"):
                    a = composer.fund_data_answer(language, question, req["fund_data"])
                if a is None:
                    doc = composer.document_answer(language, question, hits, retriever.idf) if hits else None
                    # A question about this fund or campaign is answered from its material or not at all:
                    # a general definition would look like an answer when it isn't one.
                    a = doc if doc else composer.abstained(language, question)
            meta["chunk_ids"] = a.chunk_ids
            meta["injection_skipped"] = a.injection_skipped
            result = a.to_dict()
            meta["model"] = "composer" if path == "composer" else meta["model"]
            if meta.get("llm_error"):
                meta["fallback"] = True

    meta["latency_ms"] = int((time.monotonic() - started) * 1000)
    meta["declined"] = bool(result.get("declined"))
    meta["abstained"] = bool(result.get("abstained"))
    meta["path"] = path
    meta["language"] = language
    # One log line per answer, with no question text and no personal data.
    log.info(json.dumps({"event": "answer", **{k: v for k, v in meta.items() if k != "llm_error"}, "llm_error": bool(meta.get("llm_error"))}))
    return {"answer": result, "meta": meta}
