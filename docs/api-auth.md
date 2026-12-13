# Sign-in and administration API (Part 1)

Base path: `/api`. Responses use the team envelope: `{ "success": true, "data": ... }` or
`{ "success": false, "error": { "code", "message", "fields"?, "traceId" } }`.

Signed-in requests send `Authorization: Bearer <accessToken>`. The refresh token is an httpOnly cookie
`fb_refresh` (path `/api/auth`) that the browser sends by itself; scripts never see it.

## Sign-in

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/auth/register` | `fullName, email, password, phone?` | 201. New users get the INVESTOR role. 409 `EMAIL_TAKEN`, 400 `WEAK_PASSWORD` (one field error per problem). |
| POST | `/auth/login` | `email, password` | 401 `INVALID_CREDENTIALS` (same for unknown email), 429 `ACCOUNT_LOCKED` after 5 failures, 403 `ACCOUNT_DISABLED`. |
| POST | `/auth/refresh` | (cookie) | New access token and a new cookie. 401 `NO_SESSION`, `SESSION_EXPIRED`, `SESSION_REVOKED` (an old token was reused). |
| POST | `/auth/logout` | (cookie) | Ends this device's session. |
| POST | `/auth/forgot-password` | `email` | Always the same 200 answer. Sends a link valid for 30 minutes. |
| POST | `/auth/reset-password` | `token, password` | 400 `INVALID_RESET_TOKEN`. Signs out every device. |
| POST | `/auth/change-password` | `currentPassword, newPassword` | Signed in. Returns a new access token; other devices are signed out. |

Successful sign-in, registration and refresh return:

```json
{ "accessToken": "eyJ...", "expiresIn": 900,
  "user": { "id": 2, "email": "investor@fundbridge.test", "fullName": "Demo Investor", "phone": null,
            "roles": ["INVESTOR"], "amcName": null, "preferredLanguage": "en",
            "createdAt": "2026-12-13T18:43:07.000Z", "lastLoginAt": "2026-12-13T18:45:10.000Z" } }
```

## Your own account

| Method | Path | Body |
|---|---|---|
| GET | `/users/me` | |
| PATCH | `/users/me` | `fullName, phone?, preferredLanguage` (`en` or `bn`) |

## Administration (ADMIN only; anyone else gets 401 or 403)

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/overview` | Users per role, and the AMC names (for assigning fund managers). |
| GET | `/admin/users?search=&role=&status=&page=&limit=` | `status` = `ACTIVE`, `DISABLED` or `LOCKED`. |
| GET | `/admin/users/:id` | |
| PUT | `/admin/users/:id/roles` | `{ roles: [...], amcName }`. `amcName` is required with FUND_MANAGER. 422 `CANNOT_REMOVE_OWN_ADMIN`. Audited. |
| PATCH | `/admin/users/:id/status` | `{ status: "ACTIVE" | "DISABLED" }`. Disabling signs the user out everywhere. 422 `CANNOT_DISABLE_SELF`. Audited. |
| POST | `/admin/users/:id/unlock` | Clears a sign-in lock. Audited. |
| GET | `/admin/audit-logs?action=&actor=&targetType=&outcome=&from=&to=&page=&limit=` | `from`/`to` are Bangladesh dates `YYYY-MM-DD`; `meta.actions` lists the actions present. |
| GET | `/admin/audit-logs/export?…` | CSV, up to 5,000 rows, same filters. The export is audited. |

## What other modules get

The `authenticate` middleware sets `req.user = { id, email, fullName, roles: [...], amcName }` for every
request with a valid token. Use `requireRole('ADMIN', ...)` on routes and check ownership in the
service. Write privileged changes with `recordAudit(conn, { actor: req.user, action, targetType, targetId, metadata: { before, after } })`
inside the same transaction as the change.
