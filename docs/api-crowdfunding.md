# Crowdfunding API (Part 3)

All responses use the usual envelope: `{ success: true, data, meta? }` or `{ success: false, error: { code, message, fields?, traceId } }`.
Every contribution is **simulated**: it is recorded, but no money moves.

## Campaign statuses

`DRAFT, SUBMITTED, UNDER_REVIEW, CHANGES_REQUESTED, APPROVED, OPEN, FUNDED, UNSUCCESSFUL, COMPLETED, SUSPENDED, REJECTED, CANCELLED`

| From | To | Who | Reason required |
|---|---|---|---|
| DRAFT | SUBMITTED | owner (all required fields, one PDF, organizer profile) | |
| SUBMITTED | UNDER_REVIEW | admin | |
| UNDER_REVIEW | APPROVED | admin | |
| UNDER_REVIEW | CHANGES_REQUESTED | admin | yes |
| UNDER_REVIEW | REJECTED | admin | yes |
| CHANGES_REQUESTED | SUBMITTED | owner | |
| APPROVED | OPEN | admin, or the system on the start date | |
| OPEN | FUNDED / UNSUCCESSFUL | system (target reached, or deadline passed) | |
| OPEN | SUSPENDED | admin | yes |
| SUSPENDED | OPEN | admin | |
| SUSPENDED | CANCELLED | admin | yes |
| FUNDED | COMPLETED | admin, after the organizer marks the final milestone | |
| DRAFT, SUBMITTED, CHANGES_REQUESTED, APPROVED | CANCELLED | owner or admin | |

Anything else: **409 `INVALID_TRANSITION`**. Right move, wrong actor: **403 `TRANSITION_NOT_ALLOWED`**. Missing reason: **400 `COMMENT_REQUIRED`**.

## Public

| Method | Path | Notes |
|---|---|---|
| GET | `/api/campaigns?status=&category=&search=&sort=&page=&limit=` | `status`: OPEN (default), APPROVED, FUNDED, UNSUCCESSFUL, COMPLETED. `sort`: closing, newest, progress. |
| GET | `/api/campaigns/categories` | SME, AGRICULTURE, RENEWABLE_ENERGY, INFRASTRUCTURE with open counts |
| GET | `/api/campaigns/limits` | Current contribution limits |
| GET | `/api/campaigns/:id` | 404 for drafts and review states unless you are the owner or an admin. Owner/admin also get `contributionSummary`, `allowedMoves`, `reviewComment`. |
| GET | `/api/campaigns/:id/documents/:docId/download` | PDF |

Card fields: `id, title, categoryCode, categoryName, summary, district, targetAmountBdt, raisedBdt, progressPct, contributorCount, startDate, endDate, daysLeft, status, organizationName, dataProvenance`.

## Investor (role INVESTOR)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/campaigns/:id/contributions` | Body `{ "amountBdt": "5000" }`. Header `Idempotency-Key: <8-64 letters, digits, - or _>`. 201 new, 200 replay of the same key. |
| GET | `/api/contributions/mine` | `{ totalBdt, campaigns, items[] }` |

Contribution errors: 409 `CAMPAIGN_NOT_OPEN` / `CAMPAIGN_CLOSED`, 422 `AMOUNT_TOO_SMALL` / `AMOUNT_TOO_LARGE` / `EXCEEDS_REMAINING` / `INVESTOR_CAP_REACHED`, 409 `IDEMPOTENCY_KEY_REUSED`.

## Organizer (role ORGANIZER, own campaigns only: others answer 403 `NOT_YOUR_CAMPAIGN`)

| Method | Path | Notes |
|---|---|---|
| GET / PUT | `/api/organizer/profile` | `{ organizationName, about?, website?, district? }` |
| GET | `/api/campaigns/mine` | All your campaigns, any status |
| POST | `/api/campaigns` | Only `title` is required for a draft |
| PUT | `/api/campaigns/:id` | Only in DRAFT or CHANGES_REQUESTED (else 409 `CAMPAIGN_LOCKED`) |
| POST | `/api/campaigns/:id/documents` | multipart: `file` (real PDF), `title`, `docType` (PROPOSAL, FINANCIALS, LICENSE, OTHER) |
| DELETE | `/api/campaigns/:id/documents/:docId` | Only while editable |
| POST | `/api/campaigns/:id/updates` | `{ title, body }`, from APPROVED on |
| POST | `/api/campaigns/:id/final-milestone` | `{ note }`, FUNDED only |
| POST | `/api/campaigns/:id/transition` | `{ to: "SUBMITTED" or "CANCELLED" }` |

## Administrator (role ADMIN)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/campaigns?status=&search=` | Every campaign with `allowedMoves`; `meta.counts` per status |
| POST | `/api/campaigns/:id/transition` | `{ to, comment? }` |
| POST | `/api/admin/campaigns/run-schedule` | Opens approved campaigns on their start date and settles campaigns past their deadline now |
| GET / PUT | `/api/admin/settings/crowdfunding` | `{ minContributionBdt, maxContributionBdt, perInvestorCapBdt (null = none), allowOverfunding, maxCampaignDays }` (audited) |

Audit actions: `CAMPAIGN_STATUS_CHANGED` (with before/after status, who and the reason), `CAMPAIGN_FINAL_MILESTONE`, `SETTINGS_CHANGED`.
