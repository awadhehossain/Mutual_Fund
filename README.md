# FundBridge

A web platform for the Bangladesh market that brings together a mutual fund marketplace and an investment crowdfunding marketplace. It is an academic prototype for the Software Engineering Lab: every investment and contribution is simulated, and nothing here is financial advice.

| Part | Technology | Folder |
|---|---|---|
| Database | MySQL / MariaDB in XAMPP | `server/db/` |
| Backend API | Node.js + Express | `server/` |
| Frontend | React + Vite + Tailwind + Motion + Recharts | `client/` |
| Docs | API references and design decisions | `docs/` |

## Progress

| Part | What it covers | Status |
|---|---|---|
| Mutual fund marketplace (browse) | Fund list, search and filters, fund pages with NAV history, comparison; 16 real funds with sourced NAVs | Done |
| 1. Sign-in and roles | Register, sign in, stay signed in, forgot/reset/change password, five roles, admin user management, audit log | Done |
| **2. Fund management** | Fund manager screens (create/edit funds, NAV entry and CSV, fact sheets, dividends), admin review queue with the four-eyes rule, watchlist, dividend history, asset manager pages, transparency score | **Done (this delivery)** |
| 3. Crowdfunding | Organizer campaigns, admin review queue, campaign state machine, simulated contributions | Next |
| 4. Portfolio | Simulated investment requests and approval, holdings, portfolio sections, report export | Planned |
| 5. Investor services | Notifications, complaints, consultation booking with experts | Planned |
| 6. AI assistant | Document Q&A with citations (separate FastAPI service) | Planned, last |

The fund data is real: 13 closed-end funds listed on the DSE and 3 Capitec open-end funds. Every NAV comes from a public source, with its date and URL, in `server/db/seed/bd-mutual-funds.json`.

---

## Setup (step by step)

### Step 1: Install the tools

- **XAMPP**. It includes MariaDB (shown as "MySQL") and phpMyAdmin.
- **Node.js 20 or newer**. Check with `node -v`.

> **Windows PowerShell error "running scripts is disabled"?** Run this once:
> `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`, then type `Y`.
> You can also use `npm.cmd` instead of `npm`, or open Command Prompt instead of PowerShell.

### Step 2: Start the database

1. Open the **XAMPP Control Panel**.
2. Click **Start** for **MySQL** and **Apache**.
3. Open <http://localhost/phpmyadmin>.

### Step 3: Create the database and the app user

1. In phpMyAdmin, click the **SQL** tab.
2. Paste the contents of `server/db/setup.sql` and click **Go**.

This creates the `fundbridge` database and a user `fundbridge_app` with the password `change_me_dev_only`. If you change the password there, also change `DB_PASSWORD` in Step 4.

### Step 4: Set up and start the backend

```bash
cd server
npm install
copy .env.example .env          # macOS/Linux: cp .env.example .env
```

Open `server/.env` and replace `JWT_SECRET` with a long random string. This command prints one:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Then:

```bash
npm run db:reset                # creates all tables, loads the funds and the demo accounts
npm run dev                     # starts the API on http://localhost:5000
```

Open <http://localhost:5000/api/health>. You should see `{"success":true,"data":{"api":"ok","database":"ok"}}`. Keep this terminal open: password-reset links are printed here.

**Coming from an earlier part?** Run `npm run db:reset` once. It adds the new tables (migrations 005 to 008) and loads the dividend and asset manager data.

### Step 5: Set up and start the frontend

Open a **second** terminal:

```bash
cd client
npm install
npm run dev                     # opens on http://localhost:5173
```

Open <http://localhost:5173>.

```
Browser (localhost:5173)
   │  /api/...  (+ httpOnly refresh cookie on /api/auth)
   ▼
Vite dev server ── proxy /api ──► Express API (localhost:5000)
                                     │  mysql2 pool, parameterized SQL
                                     ▼
                               XAMPP MariaDB (127.0.0.1:3306, database fundbridge)
```

---

## Demo accounts (development only)

All use the password **`Fund@12345`**. In development the sign-in page lists them; press one to fill the form.

| Role | Email |
|---|---|
| Administrator | `admin@fundbridge.test` |
| Investor | `investor@fundbridge.test` |
| Fund manager (Demo Asset Management (Sample)) | `manager@fundbridge.test` |
| Project organizer | `organizer@fundbridge.test` |
| Financial expert | `expert@fundbridge.test` |

These are sample accounts with invented names. Never load them on a real server; `db:seed` and `db:reset` refuse to run outside development.

## Try Part 1 (in the browser)

| # | Do this | You should see |
|---|---|---|
| 1 | Open <http://localhost:5173/dashboard> | You're sent to **Sign in**, and after signing in you come back to the dashboard. |
| 2 | Sign in as the administrator | The dashboard shows Administration with user counts. Your initials appear in the header. |
| 3 | Reload the page | You stay signed in (the refresh cookie brings the session back). |
| 4 | Account menu → **Users and roles** → **Manage** on Demo Investor → tick **Project organizer** → **Save roles** | "Roles saved." The table shows both roles. |
| 5 | Account menu → **Audit log** → **Details** on "Roles changed" | Before and after values of the change. **Export as CSV** downloads the log. |
| 6 | Sign out, then **Register** with your own email | The password checklist ticks as you type; you land on your dashboard as an investor. |
| 7 | Open <http://localhost:5173/admin/users> as that investor | "You don't have access to this page". |
| 8 | Sign out, **Forgot your password?**, enter your email | The same message whatever email you type. The reset link appears in the API terminal and in `server/dev-outbox/`. Open it and choose a new password. |
| 9 | Type a wrong password 5 times | The account locks for 15 minutes. The admin can unlock it from **Users and roles**. |
| 10 | **Account settings** → change password | Saved; this browser stays signed in, other devices are signed out. |

## Try Part 2 (in the browser)

| # | Do this | You should see |
|---|---|---|
| 1 | Sign in as the **fund manager** → account menu → **Manage funds** → **New fund** | A form. Fill in a name and category and press **Create draft**. You land on the fund's NAV tab. |
| 2 | Enter a NAV and press **Send NAV for review** | "Sent to an administrator for review." It is listed under *Your submissions* as "Waiting for review", not on the fund page. |
| 3 | Upload a CSV (`navDate,navValue,navAtCost`) | A report of rows sent and lines rejected, with the reason for each. |
| 4 | **Documents** tab → upload a PDF; **Dividends** tab → add `2025-26`, `4` | Both appear in the lists. A file that isn't a real PDF is refused. |
| 5 | Press **Send fund for review** | The fund shows "Waiting for review". |
| 6 | Sign in as the **administrator** → **Review queue** | The NAV batches and the fund. **Approve** the NAVs, then **Publish** the fund (or **Reject** / **Send back** with a reason, which the manager sees). |
| 7 | Sign in as the **investor**, open **Funds**, press **Watch** on a card, then account menu → **Watchlist** | The fund is on your watchlist. |
| 8 | Open *Capitec Grameen Bank Growth Fund* | **Dividend history** (sourced from Capitec) and the **Transparency** score with its breakdown. The asset manager's name links to its page. |
| 9 | Footer → **Asset managers**, **Methodology** | Each AMC with its funds; how the transparency score and returns are calculated. |

The four-eyes rule is enforced by the API, not just the screens: a fund manager gets 403 on the approve endpoint, and even an administrator can't approve a NAV they submitted themselves.

> If "reduce motion" is turned on in your operating system, animations become simple fades. This is on purpose.

## Troubleshooting

| Problem | Fix |
|---|---|
| `[db] could not connect: ECONNREFUSED` | MySQL isn't started in XAMPP, or `DB_HOST` is `localhost`. Use `127.0.0.1`. |
| `ER_ACCESS_DENIED_ERROR` | The password in `.env` doesn't match `setup.sql`, or `setup.sql` wasn't run. |
| `ER_BAD_DB_ERROR` | Run `server/db/setup.sql` in phpMyAdmin. |
| `ER_NO_SUCH_TABLE` | Run `npm run db:reset` (or `npm run db:migrate`). |
| `JWT_SECRET must be at least 32 characters` | Put a long random string in `server/.env` (see Step 4). |
| `[env] JWT_SECRET is not set` warning | Same: set it, or you'll be signed out every time the API restarts. |
| Signed out after every API restart | `JWT_SECRET` isn't set in `.env`. |
| "Too many attempts from this network" | Wait five minutes, or raise `AUTH_RATE_LIMIT_PER_5_MIN` in `.env` for local testing. |
| Can't sign in with a demo account | Run `npm run db:reset` again; the accounts are created by the seed. |
| `EADDRINUSE :5000` | Set `PORT=5050` in `server/.env` and change the proxy target in `client/vite.config.js`. |
| The page says "Cannot reach the FundBridge API" | Start the backend with `npm run dev` in `server/`. |

## Git: commit under your own name

```bash
git config user.name "Md. Awadhe Hossain"
git config user.email "149267112+awadhehossain@users.noreply.github.com"
git checkout -b part-2-fund-management
git add .
git commit -m "Add fund management: NAV review, watchlist, dividends, AMC pages"
```

`.env`, `dev-outbox/` and `uploads/` are in `.gitignore`. Commit only `.env.example`.

## What's where

```
server/
  db/setup.sql                       one-time database + user setup (phpMyAdmin)
  db/migrations/001..004_*.sql       funds, NAV history, documents, sourced-data columns
  db/migrations/005_identity.sql     users, roles, userRoles, fund manager AMC, refresh and reset tokens
  db/migrations/006_audit_logs.sql   append-only audit log (triggers refuse UPDATE/DELETE)
  db/migrations/007, 008             password-change time in ms; NAV submissions, watchlist, dividends, AMC profiles, fund review columns
  db/seed/                           bd-mutual-funds.json (sourced), seed-funds.js, seed-users.js (demo accounts)
  src/app.js | server.js             Express app, startup with DB check
  src/middleware/                    requestId, authenticate (JWT), requireRole, validate, upload, errors, rate limits
  src/shared/                        roles, audit log writer, email (SMTP or dev outbox), UTC time helpers
  src/modules/identity/              register, sign in, refresh, reset/change password, /users/me
  src/modules/administration/        users and roles, unlock/disable, audit log list and CSV export
  src/modules/funds/                 the mutual fund marketplace API; fund.management.js (review queue, dividends, AMCs),
                                     transparency.js (the score), manage.routes.js (/manage, /admin/reviews, /amcs)
  src/modules/watchlist/             an investor's watchlist
client/
  src/components/                    Header (account menu), design pieces (Guilloche, Motion), form and status components
  src/features/auth/                 AuthContext (session + token refresh), sign-in/register/reset pages, route guards
  src/features/account/              dashboard, account settings
  src/features/admin/                review queue, users and roles, audit log
  src/features/manage/               fund manager screens: fund form, NAV, documents, dividends
  src/features/watchlist/            watch button and watchlist page
  src/features/funds/                home page, fund list, fund page, comparison
  src/lib/                           API client (adds the token, refreshes once on 401), formatting, text
docs/
  api-funds.md | api-auth.md         endpoint references for teammates
  DECISIONS.md                       design decisions for the viva
```
# Mutual_Fund
