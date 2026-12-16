# Funds API reference (Member 2)

**Base URL:** `http://localhost:5000/api/funds`

**Response format.** Every response uses the team envelope:

```json
{ "success": true,  "data": { }, "meta": { } }
{ "success": false, "error": { "code": "FUND_NOT_FOUND", "message": "Fund 12 was not found.", "fields": [ ] } }
```

**Data types:**
- `DECIMAL` values (NAV, AUM, percentages from the database) are **strings**, so they stay exact. Convert them with `Number()` only for display.
- Dates are `'YYYY-MM-DD'` strings.
- Calculated metrics (returns, volatility, drawdown) are numbers in percent with 4 decimal places. For example, `13.9123` means 13.9123%.
- A missing value is `null`, and comes with a `reason`: `INSUFFICIENT_HISTORY`, `INSUFFICIENT_OBSERVATIONS`, `NO_NAV_DATA` or `NO_OVERLAPPING_PERIOD`.

**Auth.** Write endpoints need `req.user = { id, role, amcName? }`. Until the team auth is connected, send `X-Dev-Role` (and `X-Dev-Amc` for a fund manager) in development.

**Status codes:**

| Code | Meaning |
|---|---|
| 400 | Validation error (`fields` lists each problem) |
| 401 | Not signed in |
| 403 | Wrong role (`FORBIDDEN_ROLE`) or wrong AMC (`FORBIDDEN_AMC`) |
| 404 | Not found |
| 409 | Duplicate or invalid status change |
| 413 | File too large |
| 422 | Business rule, e.g. `FUND_HAS_NO_NAV` |
| 429 | Rate limited |

## Public endpoints (no login; PUBLISHED funds only)

| Method & path | Purpose |
|---|---|
| `GET /funds` | List, search, filter, sort, paginate |
| `GET /funds/filters` | Filter options with counts |
| `GET /funds/compare?ids=1,2,3` | Compare 2–4 funds over their shared period |
| `GET /funds/:id` | Fund details, latest NAV, change since previous NAV |
| `GET /funds/:id/nav?range=1M\|3M\|6M\|1Y\|3Y\|5Y\|ALL` | NAV series, oldest first |
| `GET /funds/:id/nav?from=YYYY-MM-DD&to=YYYY-MM-DD` | NAV series for custom dates |
| `GET /funds/:id/performance` | Period returns, volatility (1Y), max drawdown |
| `GET /funds/:id/documents` | Document list (metadata) |
| `GET /funds/:id/documents/:docId/download` | The PDF file |

### `GET /funds` query parameters

| Param | Example | Notes |
|---|---|---|
| `search` | `doel` | Matches fund name or AMC. `%` and `_` are matched literally. Capped at 100 characters. |
| `category` | `category=Equity&category=Balanced` | Repeat the parameter for more than one value |
| `amc` | `amc=ICB AMCL` | Repeat the parameter for more than one value |
| `fundType` | `OPEN_END` / `CLOSED_END` | |
| `riskLevel` | `LOW` / `MODERATE` / `HIGH` | |
| `minReturn1Y`, `maxReturn1Y` | `0`, `15` | Percent. Funds without a 1-year return are excluded. |
| `maxExpenseRatio` | `2` | Percent. Funds that don't disclose an expense ratio are excluded. |
| `sort` | `name`, `latestNav`, `return1Y`, `aum`, `inceptionDate` | Anything else returns 400 `INVALID_SORT_FIELD` |
| `order` | `asc` / `desc` | Missing values always sort last |
| `page`, `limit` | `1`, `12` | `limit` can be at most 50 |

Example: `GET /funds?category=Equity&sort=return1Y&order=desc&limit=2`

```json
{
  "success": true,
  "data": [
    {
      "id": 2, "name": "Grameen One: Scheme Two", "tradingCode": "GRAMEENS2", "amcName": "AIMS",
      "category": "General", "fundType": "CLOSED_END", "riskLevel": null,
      "inceptionDate": null, "currency": "BDT",
      "latestNav": "7.3564", "latestNavDate": "2026-12-10", "return1YPct": "-8.4888",
      "aumBdt": "978600000.00", "aumAsOf": "2026-11-30", "expenseRatioPct": "1.9000",
      "dataProvenance": "SOURCED"
    },
    { "id": 1, "name": "Reliance One, the first scheme of Reliance Insurance Mutual Fund", "...": "..." }
  ],
  "meta": { "page": 1, "limit": 2, "total": 3, "totalPages": 2, "sort": "return1Y", "order": "desc" }
}
```

### `GET /funds/compare?ids=1,7`

```json
{
  "success": true,
  "data": {
    "period": { "from": "2026-04-09", "to": "2026-12-10", "days": 245 },
    "reason": null,
    "basis": "PRICE_RETURN",
    "note": "Price returns calculated from NAV. ... All metrics use only the period shared by every selected fund.",
    "funds": [
      {
        "id": 2, "name": "Grameen One: Scheme Two", "latestNav": "16.1300", "...": "...",
        "firstNavDate": "2023-12-14", "frequency": "WEEKLY", "observationsInPeriod": 36,
        "metrics": {
          "totalReturnPct": -25.7683, "annualizedReturnPct": null,
          "volatilityPct": 24.0963, "maxDrawdownPct": -27.2302,
          "periods": [{ "key": "1M", "startDate": "2026-11-05", "returnPct": -5.1558, "reason": null }],
          "reasons": { "annualizedReturn": "INSUFFICIENT_HISTORY", "volatility": null, "maxDrawdown": null }
        }
      }
    ],
    "chart": [{ "navDate": "2026-04-09", "1": 100, "7": 100 }, { "navDate": "2026-04-16", "1": 100.1705, "7": 101.906 }]
  }
}
```

In the comparison, `chart` is the "Growth of 100" series: each fund is rebased to 100 on `period.from`.

### `GET /funds/:id` (fields other members may rely on)

| Field | Notes |
|---|---|
| `id`, `name`, `amcName`, `category`, `fundType`, `riskLevel` | |
| `latestNav`, `latestNavDate` | Used by the portfolio module for simulated valuations |
| `navChange` | `{ previousNav, previousNavDate, changePct }` or `null` |
| `dataProvenance` | `SAMPLE` or `SOURCED`. Show a badge for `SAMPLE`. |
| `tradingCode` | DSE trading code, or null for open-end funds. Searchable. |
| `latestNavAtCost`, `latestNavSource` | Detail only: NAV at cost and the source of the latest NAV. |
| NAV points | Each point has `navValue` (market), `navAtCost` and `source`. |

I keep these field names stable. Any change will be noted here first.

## Write endpoints (ADMIN, or FUND_MANAGER of the same AMC)

| Method & path | Body | Notes |
|---|---|---|
| `POST /funds` | fund JSON | New funds start as `DRAFT`. A fund manager can only use their own `amcName`. |
| `PUT /funds/:id` | fund JSON (full) | A fund manager cannot move a fund to another AMC |
| `PATCH /funds/:id/status` | `{ "status": "PUBLISHED" }` | Only an ADMIN may publish, and the fund needs at least one NAV. Allowed changes: DRAFT→PUBLISHED/ARCHIVED, PUBLISHED→DRAFT/ARCHIVED, ARCHIVED→DRAFT. |
| `DELETE /funds/:id` | – | Archives the fund (soft delete). Rows are never removed. |
| `POST /funds/:id/nav` | one `{navDate, navValue}` or an array of up to 1000 | All-or-nothing. A duplicate date returns 409 `DUPLICATE_NAV_DATE`. `?mode=upsert` overwrites instead. |
| `PUT /funds/:id/nav/:navId` | `{ "navValue": "12.3456", "source": "..." }` | |
| `DELETE /funds/:id/nav/:navId` | – | |
| `POST /funds/:id/nav/import` | multipart `file` (CSV: `navDate,navValue`) | Returns a per-line report of accepted and rejected rows |
| `POST /funds/:id/documents` | multipart: `file` (PDF ≤ 10 MB), `title`, `docType`, `publishedDate?` | The file's real content is checked (`%PDF-`), not just its extension |
| `DELETE /funds/:id/documents/:docId` | – | Removes the row and the file |

**Fund JSON fields:**
- Required: `name`, `amcName`, `category`, `fundType`.
- Optional: `tradingCode`, `riskLevel`, `inceptionDate`, `currency` (default BDT), `faceValue`, `aumBdt`, `aumAsOf`, `expenseRatioPct`, `minInvestmentBdt`, `benchmarkName`, `objective`, `description`, `riskDisclosure`, `dataProvenance` (`SAMPLE` | `SOURCED`), `sourceNote`.
- Rules:
  - `aumAsOf` is required when `aumBdt` is set.
  - `sourceNote` is required for `SOURCED` data.
  - Dates cannot be in the future.

**Every NAV change refreshes the cached summary in the same transaction:** `funds.latestNav`, `latestNavDate` and `return1YPct`.

## Part 2 endpoints

### Fund managers and administrators (role FUND_MANAGER or ADMIN)

| Method | Path | Notes |
|---|---|---|
| GET | `/manage/funds?status=&search=` | Funds you can manage (your AMC, or all for an admin), any status, with `pendingNavCount` and review state. |
| GET | `/manage/nav-submissions?status=` | NAV submissions for your AMC's funds. |
| GET | `/funds/:id/nav-submissions` | Submissions for one fund, with the administrator's decision and note. |
| POST | `/funds/:id/submit-review` | A draft fund asks to be published. 422 `FUND_HAS_NO_NAV` without any NAV. |
| POST | `/funds/:id/nav` | **Fund manager: 202 Accepted**, `{ status: "PENDING", batchId, submitted }`. Admin: 201, published. 409 `PENDING_SUBMISSION_EXISTS`. |
| POST | `/funds/:id/nav/import` | CSV `navDate,navValue[,navAtCost]`. Fund manager: 202 with a per-line report. |
| PUT | `/funds/:id/nav/:navId` | Fund manager: a correction (202). Admin: direct (200). |
| DELETE | `/funds/:id/nav/:navId` | Admin only (fund manager: 403 `NAV_DELETE_REQUIRES_ADMIN`). |
| POST / DELETE | `/funds/:id/dividends[/:dividendId]` | `{ financialYear: "2025-26", ratePct, kind, recordDate?, note?, source?, sourceUrl? }`. 409 for a year already recorded. |

### Review queue (ADMIN)

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/reviews` | `{ counts, navSubmissions, funds }`: pending NAVs and draft funds sent for review. |
| GET | `/admin/reviews/counts` | `{ pendingNav, fundsWaiting }`. |
| POST | `/admin/reviews/nav/approve` | `{ ids, note? }`. Copies the values to the NAV history and refreshes the fund summary. 403 `CANNOT_REVIEW_OWN_SUBMISSION`, 409 `ALREADY_REVIEWED`. |
| POST | `/admin/reviews/nav/reject` | `{ ids, note }` (reason required). |
| POST | `/admin/reviews/funds/:id/return` | `{ note }`: sends a draft back to its fund manager. Publish with `PATCH /funds/:id/status`. |

### Public and investor

| Method | Path | Notes |
|---|---|---|
| GET | `/funds/:id/dividends` | Declared dividends, newest year first, with source. |
| GET | `/amcs`, `/amcs/:name` | Asset managers built from published funds; one AMC includes its funds. |
| GET / PUT / DELETE | `/watchlist`, `/watchlist/:fundId` | INVESTOR only, private, up to 50 funds. |

Fund list items now include `transparencyScore`; the fund detail includes the full `transparency` breakdown (`score`, `disclosure.items`, `freshness`).
