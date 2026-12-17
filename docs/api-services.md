# Investor services API (Part 5)

Envelope: `{ success: true, data, meta? }` or `{ success: false, error: { code, message, fields?, traceId } }`. Times are UTC ISO strings; screens show Bangladesh time.

## Notifications (any signed-in user; only their own)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/notifications?unread=1&page=&limit=` | Newest first. `meta.unread` = unread count. Items: `{ id, category, title, body, link, read, createdAt }` |
| GET | `/api/notifications/unread-count` | `{ unread }` (the bell polls this) |
| POST | `/api/notifications/:id/read` | Someone else's id: 404 |
| POST | `/api/notifications/read-all` | |

Categories: `REQUEST, CONTRIBUTION, CAMPAIGN, CAMPAIGN_UPDATE, NAV, FUND_REVIEW, CONSULTATION, COMPLAINT, SYSTEM`. `link` is a path inside the app.

## Complaints

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/api/complaints` | signed in | `{ category, subject, description, relatedLink? }`. `relatedLink` must start with `/`. Max 5 open. |
| GET | `/api/complaints/mine` | signed in | |
| GET | `/api/complaints/:id` | owner or admin | Others: 404. Includes `history[]`, `attachments[]`, `can` (which actions apply). |
| POST | `/api/complaints/:id/comments` | owner or admin | `{ text }`; only while OPEN or IN_PROGRESS |
| POST | `/api/complaints/:id/attachments` | owner | multipart `file`: PDF, PNG or JPEG (checked by content), 5 MB, max 3 |
| GET | `/api/complaints/:id/attachments/:attId/download` | owner or admin | |
| POST | `/api/complaints/:id/withdraw` | owner | |
| POST | `/api/complaints/:id/reopen` | owner | `{ text }` (reason), within 14 days of the resolution |
| GET | `/api/admin/complaints?status=&assigned=me|unassigned&category=` | admin | `meta.counts` per status |
| GET | `/api/admin/complaints/assignees` | admin | Active administrators |
| POST | `/api/admin/complaints/:id/assign` | admin | `{ assigneeId? }` (default: yourself). OPEN → IN_PROGRESS. Audited. |
| POST | `/api/admin/complaints/:id/resolve` | admin | `{ text }` (the resolution). Audited. |

Errors: 409 `INVALID_TRANSITION`, 403 `TRANSITION_NOT_ALLOWED`, 400 `TEXT_REQUIRED`, 409 `REOPEN_PERIOD_OVER`, 409 `COMPLAINT_CLOSED`, 400 `INVALID_FILE_TYPE`, 409 `TOO_MANY_FILES`, 422 `NOT_AN_ADMIN`.

## Experts and consultations

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/experts` | public | Profiles with `openSlotCount` and `nextSlots` (no emails) |
| GET | `/api/experts/:id` | public | Profile and free times in the next 30 days |
| GET / PUT | `/api/expert/profile` | EXPERT | `{ headline, bio, specialties[], languages[], qualifications, sessionMinutes (20/30/45/60), acceptingBookings }` |
| GET | `/api/expert/slots` | EXPERT | Upcoming free and booked times |
| POST | `/api/expert/slots` | EXPERT | `{ startsAt: "2026-12-20T15:00:00+06:00", repeatWeeks: 1-8 }`. Overlaps are skipped and reported. |
| DELETE | `/api/expert/slots/:id` | EXPERT | Free times only (409 `SLOT_BOOKED`) |
| POST | `/api/consultations` | INVESTOR | `{ slotId, topic, question? }`. 409 `SLOT_TAKEN`, `ALREADY_BOOKED_WITH_EXPERT`, `TOO_MANY_BOOKINGS`, `SLOT_TOO_SOON` |
| GET | `/api/consultations/mine` | investor or expert | Each item has `role` and `allowedMoves` |
| GET | `/api/consultations/:id` | the two participants | Others: 404 |
| POST | `/api/consultations/:id/confirm` | expert | `{ meetingLink? }` (https only) |
| POST | `/api/consultations/:id/decline` | expert | `{ reason }` |
| POST | `/api/consultations/:id/cancel` | either | `{ reason }` (required from the expert) |
| POST | `/api/consultations/:id/complete` | expert | `{ note? }`, after the start time |
| GET / POST | `/api/consultations/:id/messages?after=` | the two participants | `{ text }` to send |

The scheduled job (every 5 minutes, or **Run the check now** = `POST /api/admin/campaigns/run-schedule`) sends reminders a day before confirmed consultations and expires unanswered requests at their start time.
