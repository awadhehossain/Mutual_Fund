"""FundBridge AI service. Only the FundBridge backend calls it, with the shared service token.

Run:  uvicorn app.main:app --host 127.0.0.1 --port 8000"""
import hashlib
import hmac
import logging
import re

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from . import guardrails, lang
from .chunking import chunk_pages
from .config import load_settings
from .llm import PROMPT_VERSION, LlmClient
from .pdf import extract_pages
from .pipeline import answer
from .retrieval import Retriever
from .store import Store

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
settings = load_settings()
store = Store(settings.data_dir / "index.db")
retriever = Retriever()
retriever.rebuild(store.all_chunks())
llm = LlmClient(settings.llm_provider, settings.llm_model, settings.llm_api_key, settings.llm_base_url, settings.llm_timeout_s)

app = FastAPI(title="FundBridge AI service", version="1.0.0", docs_url=None if settings.env == "production" else "/docs", redoc_url=None)

MAX_PDF_BYTES = 20 * 1024 * 1024
DOC_KEY = re.compile(r"^(fund-doc|campaign-doc):\d{1,10}$")


def require_token(x_service_token: str = Header(default="")) -> None:
    if not hmac.compare_digest(x_service_token.encode(), settings.service_token.encode()):
        raise HTTPException(status_code=401, detail={"code": "BAD_SERVICE_TOKEN", "message": "Missing or wrong service token."})


@app.exception_handler(HTTPException)
async def http_error(_req, exc: HTTPException):
    detail = exc.detail if isinstance(exc.detail, dict) else {"code": "ERROR", "message": str(exc.detail)}
    return JSONResponse(status_code=exc.status_code, content={"success": False, "error": detail})


@app.get("/health")
def health():
    docs = store.documents()
    return {
        "status": "ok",
        "provider": settings.llm_provider,
        "model": settings.llm_model or "composer",
        "promptVersion": PROMPT_VERSION,
        "documents": len(docs),
        "chunks": sum(d["chunk_count"] for d in docs),
    }


@app.get("/v1/documents", dependencies=[Depends(require_token)])
def list_documents():
    return {"success": True, "data": store.documents()}


@app.post("/v1/documents", dependencies=[Depends(require_token)])
async def ingest(
    file: UploadFile = File(...),
    doc_key: str = Form(...),
    title: str = Form(..., max_length=200),
    doc_type: str = Form(..., max_length=40),
    published_date: str | None = Form(default=None),
    owner_label: str | None = Form(default=None, max_length=200),
):
    if not DOC_KEY.match(doc_key):
        raise HTTPException(400, {"code": "BAD_DOC_KEY", "message": "doc_key must look like fund-doc:12 or campaign-doc:4."})
    if published_date and not re.match(r"^\d{4}-\d{2}-\d{2}$", published_date):
        raise HTTPException(400, {"code": "BAD_DATE", "message": "published_date must be YYYY-MM-DD."})
    data = await file.read(MAX_PDF_BYTES + 1)
    if len(data) > MAX_PDF_BYTES:
        raise HTTPException(413, {"code": "FILE_TOO_LARGE", "message": "PDFs up to 20 MB can be indexed."})
    try:
        pages = extract_pages(data)
    except ValueError as exc:
        raise HTTPException(422, {"code": "UNREADABLE_PDF", "message": str(exc)}) from exc
    chunks = chunk_pages(pages)
    flags = sum(guardrails.count_injection(p.text) for p in pages)
    meta = {
        "doc_key": doc_key,
        "title": title,
        "doc_type": doc_type,
        "published_date": published_date,
        "owner_label": owner_label,
        "sha256": hashlib.sha256(data).hexdigest(),
        "pages": len(pages),
        "injection_flags": flags,
    }
    store.upsert_document(meta, [{"page": c.page, "heading": c.heading, "text": c.text, "tokens": lang.tokens(c.text.replace("§ ", ""))} for c in chunks])
    retriever.rebuild(store.all_chunks())
    logging.getLogger("fundbridge.ai").info('{"event": "indexed", "doc_key": "%s", "pages": %d, "chunks": %d, "injection_flags": %d}', doc_key, len(pages), len(chunks), flags)
    return {"success": True, "data": {"doc_key": doc_key, "pages": len(pages), "chunks": len(chunks), "sha256": meta["sha256"], "injection_flags": flags}}


@app.delete("/v1/documents/{doc_key}", dependencies=[Depends(require_token)])
def remove(doc_key: str):
    if not DOC_KEY.match(doc_key):
        raise HTTPException(400, {"code": "BAD_DOC_KEY", "message": "Unknown document key format."})
    removed = store.delete_document(doc_key)
    retriever.rebuild(store.all_chunks())
    return {"success": True, "data": {"doc_key": doc_key, "removed": removed}}


class Turn(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    text: str = Field(max_length=4000)


class AskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    allowed_doc_keys: list[str] = Field(default_factory=list, max_length=1000)
    fund_data: dict | None = None
    portfolio: dict | None = None
    history: list[Turn] = Field(default_factory=list, max_length=8)

    @field_validator("allowed_doc_keys")
    @classmethod
    def keys_look_right(cls, v):
        bad = [k for k in v if not DOC_KEY.match(k)]
        if bad:
            raise ValueError(f"bad document keys: {bad[:3]}")
        return v


@app.post("/v1/answer", dependencies=[Depends(require_token)])
def ask(req: AskRequest):
    body = req.model_dump()
    body["history"] = [t for t in body["history"]]
    result = answer(req.question.strip(), body, retriever, llm, settings.top_k)
    return {"success": True, "data": result}
