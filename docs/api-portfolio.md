# Portfolio API (Part 4)

Everything here is **simulated**: no money is paid and no units exist. Rows are `SIMULATED` (or `SAMPLE` for seeded demo data).
Envelope: `{ success: true, data, meta? }` or `{ success: false, error: { code, message, fields?, traceId } }`.

## Investor (role INVESTOR; only their own data)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/investment-requests/simulate` | Header `Idempotency-Key: <UUID>` (required). Body `{ "fundId": 3, "amountBdt": "20000" }`. 201 new, 200 replay. |
| POST | `/api/withdrawal-requests/simulate` | Same header. Body `{ "fundId": 3, "units": "1500.000000" }` (up to 6 decimals). |
| GET | `/api/investment-requests/:id`, `/api/withdrawal-requests/:id` | Someone else's request answers 404. |
| POST | `/api/investment-requests/:id/cancel`, `/api/withdrawal-requests/:id/cancel` | Only while `PENDING_REVIEW` (else 409). |
| GET | `/api/portfolio` | `{ asOf, funds: { holdings[], totals, allocationByCategory[] }, crowdfunding: { items[], totals, byStatus[] }, pending }`. The two sections are never added together. |
| GET | `/api/portfolio/history` | `{ events[] (ledger, newest first), valueSeries[] ({ date, valueBdt, costBdt }) }` |
| GET | `/api/portfolio/requests?status=&kind=` | Both kinds, newest first |
| GET | `/api/portfolio/limits` | `{ minRequestBdt, maxRequestBdt }` |
| GET | `/api/portfolio/report?format=pdf|csv` | File download |

Errors: 400 `IDEMPOTENCY_KEY_REQUIRED`, 409 `IDEMPOTENCY_KEY_REUSED`, 422 `AMOUNT_TOO_SMALL` / `AMOUNT_TOO_LARGE` / `FUND_HAS_NO_NAV` / `NO_HOLDING` / `INSUFFICIENT_UNITS`, 409 `TOO_MANY_PENDING_REQUESTS` / `REQUEST_NOT_PENDING`, 404 `REQUEST_NOT_FOUND` / `FUND_NOT_FOUND`.

## Administrator (role ADMIN)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/requests?status=&kind=` | Both kinds with investor name and email. Pending ones carry `preview` (NAV, date and the units or amount approval would give). `meta.counts` = pending per kind. |
| POST | `/api/admin/requests/investment/:id/approve` | Body `{ note? }`. One transaction: NAV on or before the request date, units (6 dp, half-even), holding, ledger line, request, audit. |
| POST | `/api/admin/requests/withdrawal/:id/approve` | Amount = units × NAV (2 dp, half-even); average cost removed; realized gain recorded. |
| POST | `/api/admin/requests/:kind/:id/reject` | Body `{ note }` (required, the investor sees it). |

403 `CANNOT_REVIEW_OWN_REQUEST`, 422 `NO_NAV_FOR_REQUEST_DATE`, 409 `INSUFFICIENT_UNITS` (holding fell below the request).

Audit actions: `INVESTMENT_REQUEST_SUBMITTED / _APPROVED / _REJECTED / _CANCELLED`, and the same for `WITHDRAWAL_REQUEST_…`.
