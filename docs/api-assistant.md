# AI assistant API (Part 6)

Envelope: `{ success: true, data }` or `{ success: false, error: { code, message, fields?, traceId } }`. Times are UTC ISO strings.

The browser talks only to the Express API. Express calls the separate AI service (`ai-service/`, FastAPI) with the header `X-Service-Token`.

## Assistant (any signed-in user)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/assistant/status` | `{ available, mode: DOCUMENTS_ONLY | LANGUAGE_MODEL | null, documents, canExplainPortfolio }` |
| POST | `/api/assistant/chat` | Ask a question. Limited to 20 per user per 5 minutes (429 `RATE_LIMITED`). |
| GET | `/api/assistant/conversations` | The user's conversations, newest first (max 50): `{ id, title, scopeType, scopeId, createdAt, updatedAt }` |
| GET | `/api/assistant/conversations/:id` | `{ ...conversation, scopeLabel, messages[] }`. Someone else's: 404 `CONVERSATION_NOT_FOUND`. |
| DELETE | `/api/assistant/conversations/:id` | Deletes it with its messages. Someone else's: 404. |

### POST /api/assistant/chat

Body (strict):

```json
{ "message": "What are the risks of this project?", "scope": { "type": "CAMPAIGN", "id": 4 } }
{ "message": "And how will the money be used?", "conversationId": 12 }
```

- `message`: 2 to 1000 characters, English or Bangla.
- `scope.type`: `GENERAL` (default), `FUND`, `CAMPAIGN` (both need `id`) or `PORTFOLIO`. A follow-up with `conversationId` keeps that conversation's scope.
- `FUND`: the fund must be visible to the user (404 otherwise); the AI gets the fund's FundBridge data and its documents.
- `CAMPAIGN`: the campaign must be visible to the user (404 `CAMPAIGN_NOT_FOUND` otherwise); only its documents are searched, and only if it is public.
- `PORTFOLIO`: investors only (403 `INVESTOR_ONLY`); the AI gets percentages and counts, never fund names or amounts.

Response `data`:

```json
{
  "conversationId": 12,
  "scope": { "type": "CAMPAIGN", "id": 4, "label": "Rooftop solar for a small garment factory (Sample)" },
  "message": {
    "id": 70, "role": "ASSISTANT", "language": "en", "dataProvenance": "AI_GENERATED", "createdAt": "…",
    "content": "full answer as plain text",
    "answer": {
      "language": "en",
      "kind": "documents | fund_data | portfolio | glossary | declined | abstained",
      "shortAnswer": "The “5. Risks” section of Project proposal (Sample) says:",
      "shortCites": [],
      "bullets": [{ "text": "In a real campaign, money can be lost in full.", "cites": [1] }],
      "sources": [{ "n": 1, "kind": "document", "title": "Project proposal (Sample)", "owner": "Rooftop solar …", "page": 1,
                    "published": "2026-11-30", "doc_key": "campaign-doc:4", "chunk_id": 1, "citation": "[Project proposal (Sample), …, p. 1, published 2026-11-30]" }],
      "declined": false, "abstained": false, "needed": null,
      "disclaimer": "Educational information only, not financial advice. FundBridge figures are simulated or sample data."
    }
  },
  "meta": { "provider": "none", "model": "composer", "path": "composer", "declined": false, "abstained": false, "fallback": false }
}
```

- `declined: true`: a buy/sell/hold/contribute, prediction or legitimacy question. No search or model call was made.
- `abstained: true`: `shortAnswer` is exactly "I can't determine that from the available documents." (Bangla: "উপলব্ধ নথি থেকে আমি এটি নির্ধারণ করতে পারছি না।"), and `needed` says what a document would have to cover.
- AI service down, slow (20 s) or refusing the token: 503 `AI_UNAVAILABLE`, nothing is saved. After 3 failures in a row the API stops calling it for 30 seconds.

## Admin (ADMIN)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/ai` | `{ service, breaker, documents[], waiting[], indexedCount, last7Days }`. `documents[]`: `{ docKey, sourceType, sourceId, title, status: INDEXED | FAILED, pages, chunks, injectionFlags, error, ownerLabel, ownerId, indexedAt }`. `last7Days`: `{ answers, declined, abstained, averageLatencyMs, byModel[] }`. Counts only, no question text. |
| POST | `/api/admin/ai/sync` | Sends new or changed PDFs to the AI service and removes ones that are no longer public: `{ indexed, unchanged, removed, failed, missingFiles, error }`. The server also runs this every 5 minutes. |

Which PDFs may be indexed: documents of **published** funds, and documents of campaigns the public can open (approved, open, funded, unsuccessful, completed, or paused/cancelled after opening). Document keys are `fund-doc:<documentId>` and `campaign-doc:<documentId>`.

## AI service (internal, `ai-service/`, port 8000)

Every `/v1` route needs `X-Service-Token` (401 otherwise). `/docs` is turned off when `APP_ENV=production`.

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | No token. `{ status, provider, model, promptVersion, documents, chunks }` |
| GET | `/v1/documents` | One row per indexed document (`doc_key`, `title`, `sha256`, pages, passages, flags); the backend compares `sha256` to decide what to resend |
| POST | `/v1/documents` | multipart: `file` (PDF, max 20 MB, 200 pages), `doc_key`, `title`, `doc_type`, `published_date`, `owner_label`. Replaces an earlier version. 422 `UNREADABLE_PDF` for a non-PDF, a password-protected PDF or one with no text. Returns `{ pages, chunks, injection_flags }`. |
| DELETE | `/v1/documents/{doc_key}` | Removes it and its passages |
| POST | `/v1/answer` | `{ question, allowed_doc_keys[], fund_data?, portfolio?, history[≤8] }` → `{ answer, meta }`. `meta`: `provider, model, prompt_version, chunk_ids, latency_ms, tokens_in, tokens_out, path, language, declined, abstained, fallback, post_check_failed` |

Order inside `/v1/answer`:

1. Advice check: a buy/sell/hold/contribute, prediction or legitimacy question is declined at once.
2. Search the allowed documents (BM25).
3. If a language model is configured and there is material, the model writes the answer from the passages, fund data or portfolio; the citation check turns an uncited answer into "can't determine". A model error falls back to step 4.
4. Without a model: a general "what is" question gets the glossary; a portfolio question gets the percentages; a fund question gets FundBridge data; otherwise the matching sentences or section of the documents; otherwise "can't determine".
