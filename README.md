# Sweety — Blood Glucose Tracker

A small full-stack app where a patient records up to 4 blood glucose readings a day and views daily, month-to-date and previous-month reports.

**Stack:** Node.js + Express · PostgreSQL · React (Vite). Passwords are hashed with bcrypt; the session is a signed token kept in an httpOnly cookie.

## Screenshots
![Dashboard: latest reading, time in range, averages, today's readings and the calendar](docs/screenshots/04-dashboard.png)

| | |
|---|---|
| ![Log in screen](docs/screenshots/01-login.png) Log in | ![Create account screen](docs/screenshots/02-create-account.png) Create account |
| ![Message shown for a wrong email or password](docs/screenshots/03-login-error.png) Wrong email or password | ![Add reading form refusing a slot that is already used](docs/screenshots/06-add-reading-validation.png) A slot can be used once per day |
| ![Dashboard after a reading was saved](docs/screenshots/07-reading-added.png) Reading saved | ![Month chart with one day's readings](docs/screenshots/11-month-chart.png) Month chart |
| ![Daily report](docs/screenshots/08-report-daily.png) Daily report | ![Month-to-date report](docs/screenshots/09-report-month-to-date.png) Month-to-date report |
| ![Last-month report](docs/screenshots/10-report-last-month.png) Last-month report | ![The whole dashboard page](docs/screenshots/05-dashboard-full.png) Whole dashboard |

The screenshots show the demo account created by `npm run seed` (step 4).

## Requirements
Node.js 20+ and PostgreSQL 14+ (or Docker for the database).

## 1. Install
```bash
cd server && npm install
cd ../client && npm install
```

## 2. Create your local secrets
```bash
cd server
npm run setup
```
This writes two git-ignored files with a random database password and session secret: `.env` in the project root (read by Docker Compose) and `server/.env` (read by the API). Existing files are never overwritten and nothing secret is printed. To do it by hand instead, copy `.env.example` and `server/.env.example` and fill in the blanks.

There are no default passwords or secrets anywhere in the project. The API refuses to start without a `JWT_SECRET` of at least 32 characters, and Docker Compose refuses to start without `POSTGRES_PASSWORD`.

## 3. Set up the database
**Option A – Docker (easiest):** from the project root
```bash
docker compose up -d db
```
**Option B – local PostgreSQL:** create a `sweety` database and user yourself, and put their connection string in `server/.env` as `DATABASE_URL`.

Then create the tables:
```bash
cd server
npm run db:init
```
The database starts empty. Open the app and choose **Create account** to make your own login, or load the demo account in step 4.

> A PostgreSQL volume keeps the password it was first created with. If you used an earlier version of this project, either keep that password in `.env` or remove the old volume with `docker compose down -v` (this deletes its data).

## 4. Demo data (optional)
```bash
cd server
npm run seed
```
Creates one demo account, `demo@sweety.local`, with about 280 sample readings over the last 75 days, so the daily, month-to-date and last-month reports all have data. The script prints the password: it is random and new on every run, so the repository never contains a working login.

Running it again resets that one account (new password, fresh readings); other accounts are never touched. It only runs when you ask for it and refuses to run when `NODE_ENV=production`.

## 5. Run
```bash
cd server && npm run dev   # API on http://127.0.0.1:4000
cd client && npm run dev   # app on http://localhost:5173 (proxies /api to the API)
```
Everything in Docker instead (database + API): `docker compose up -d --build`, then run only the client.

## 6. Tests
```bash
cd server && npm test        # unit tests (no database needed)
cd client && npm test        # React Testing Library tests for the reading form and the month chart
```
API integration tests need a throw-away database; they are skipped otherwise:
```bash
cd server
TEST_DATABASE_URL=postgres://sweety:<password>@127.0.0.1:5432/sweety_test npm test
```
(`createdb sweety_test` first. The `users` and `readings` tables in that database are emptied, so never point this at real data.)

| Test file | What it covers |
|---|---|
| `server/tests/rules.test.js` | every validation rule and message, strict value/date/slot parsing, report date ranges (incl. January → December and leap-year February), average rounding, empty state, client-date handling |
| `server/tests/config.test.js` | startup checks: missing, short or placeholder session secret, missing database URL, cookie and origin settings |
| `server/tests/api.test.js` | bcrypt hashing, login, duplicate email, sign-up validation, httpOnly session cookie, CSRF and CORS protection, security headers, logout revoking the session, deleted accounts, rate limits, validation over HTTP, simultaneous duplicate saves, users cannot see/edit/delete each other's readings, report numbers, pagination and range filter, malformed and oversized requests |
| `server/tests/demo-data.test.js` | the seed's sample readings obey the same rules as typed-in readings, reach back to the start of the previous month, and never include a meal that has not happened yet today |
| `client/src/ReadingModal.test.jsx` | form validation messages, successful save, server error display |
| `client/src/components/TrendChart.test.jsx` | grouping readings by day, the chart's value scale, empty state, month summary and arrow-key reading of each day |

## API
All responses are JSON. Errors look like `{ "error": "message", "field": "name-or-null" }`.

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | returns `{ user }` and sets the session cookie |
| POST | `/api/auth/logout` | ends the session on the server and clears the cookie |
| GET | `/api/auth/me` | current user |
| GET | `/api/readings?page=1&limit=20` | own readings, newest first. Optional `date`, `from`, `to` filters; `limit` up to 500 |
| POST / PUT / DELETE | `/api/readings[/:id]` | validated server-side (422 with `error` + `field`) |
| GET | `/api/reports?date=YYYY-MM-DD` | daily (with readings), month-to-date, previous month |
| GET | `/api/health` | `{ "status": "ok" }` when the API can reach the database |

Every POST, PUT and DELETE must carry the header `X-Requested-With: sweety-web` (see Security).

## Configuration
Every variable is listed, without values, in three templates: `.env.example` (Docker Compose), `server/.env.example` (the API) and `client/.env.example` (the client, nothing required).

| Variable | Where | Meaning |
|---|---|---|
| `JWT_SECRET` | both | signs session cookies. Required, 32+ random characters |
| `POSTGRES_PASSWORD` | root `.env` | password of the `sweety` database user in Docker |
| `DATABASE_URL` | `server/.env` | PostgreSQL connection string. Required |
| `CLIENT_ORIGIN` | both | browser origins allowed to call the API, comma separated, e.g. `https://app.example.com` |
| `COOKIE_SECURE` | both | `true` = cookie is sent over HTTPS only. Defaults to `true` when `NODE_ENV=production` |
| `TRUST_PROXY` | `server/.env` | number of reverse proxies in front of the API, so rate limits see the real client address |
| `HOST`, `PORT` | `server/.env` | listen address (default `127.0.0.1`) and port (default `4000`) |
| `NODE_ENV` | `server/.env` | `production` makes cookies HTTPS-only by default and blocks `npm run seed`. Leave unset locally |
| `TEST_DATABASE_URL` | shell only | throw-away database for the API integration tests. Deliberately not read from `.env` |
| `VITE_API_URL` | `client/.env` | only if the API is hosted on another origin. Not needed locally (the dev server proxies `/api`) |

## Security
- **Passwords:** bcrypt (cost 12). 8 to 72 characters; the most common passwords are refused. Login gives the same answer, in the same time, for an unknown email and a wrong password.
- **Sessions:** a signed token in an `HttpOnly`, `SameSite=Strict` cookie scoped to `/api`, valid for 7 days. Page scripts cannot read it and nothing is kept in `localStorage`. Logging out invalidates the session on the server, so a copied cookie stops working (this signs the account out on every device).
- **Cross-site requests (CSRF):** state-changing requests need the `X-Requested-With` header and, when the browser sends an `Origin`, it must be an allowed one. CORS only answers the origins in `CLIENT_ORIGIN`.
- **Brute force:** failed logins are limited to 10 per 15 minutes per address and per email, sign-ups to 10 per hour per address, and all requests to 300 per minute per address. Limits are kept in memory, so they reset on restart and are per process.
- **Input:** every query is parameterised; every reading query is scoped to the logged-in user; bodies are capped at 10 kB; values, dates, slots and ids are strictly parsed. The same rules are enforced by database constraints.
- **Headers:** `helmet` defaults plus a deny-all Content-Security-Policy on the API, and `Cache-Control: no-store` so health data is not cached.
- **Secrets and containers:** no secrets in the repository; `.env` files are git-ignored and kept out of the Docker image. The database and API ports are published on `127.0.0.1` only. The API container runs as a non-root user with a read-only filesystem and no Linux capabilities.

### Before putting real patient data on it
- Serve the client and the API over **HTTPS** on the same site (for example one domain with a reverse proxy sending `/api` to the API). Keep `COOKIE_SECURE=true`, set `CLIENT_ORIGIN` to the real origin and `TRUST_PROXY` to the number of proxies.
- Use a managed or otherwise backed-up PostgreSQL with encrypted connections, and restrict who can reach it.
- If the app is opened through a tunnel or another hostname, add that exact origin to `CLIENT_ORIGIN`.
- Blood glucose readings are health data. Check which privacy rules apply where you operate before collecting them from real patients.

## Project layout
```
server/  src/config.js   reads and validates the environment
         src/rules.js    pure business rules (validation, ranges, summary)
         src/app.js      Express app: security middleware, sessions, routes
         sql/schema.sql  tables, constraints, index
         scripts/        setup-env.js, init-db.js, seed.js (sample values in demo-data.js)
client/  src/Auth.jsx, Dashboard.jsx, ReadingModal.jsx, components/
docs/    screenshots/
```
Rules are enforced in three places: the form (instant feedback), the API (`rules.js`) and the database (`CHECK` and `UNIQUE (user_id, reading_date, slot)` constraints).

## Notes
**Assumptions**
- "Today" for the future-date rule is the browser's local date, sent as `X-Client-Date` and trusted only if within one day of the server's date; otherwise the server's date is used. This stops users in other time zones being told today is "in the future".
- Editing validates against the user's *other* readings, so changing a reading never conflicts with itself.
- If a day already has 4 readings, the "maximum 4" message wins over "slot already used".
- "Monthly" is the whole calendar month before the selected date's month.
- Colour hints (below 70, 70–180, above 180 mg/dl) are only a visual guide, not medical advice.
- The figure on the login screen ("112 mg/dl") is an illustration of the product, not a real reading.
- Limiting failed logins per email means someone who knows an address can lock that account's login for up to 15 minutes. That is the usual trade-off against password guessing.
- The demo account is opt-in: nothing is seeded automatically, and its password is generated when the seed runs rather than written in this README, so a deployed copy never has a known login.

**Bonus tasks included:** pagination on `GET /api/readings`, line chart of the month (custom SVG, no chart library), `docker-compose.yml` (PostgreSQL + API), frontend tests with React Testing Library.
**Not done:** Redis caching, BullMQ reminder job, doctor role.

**With more time**
- Email verification, password reset and change-password (which would also sign out other devices).
- Per-device sessions, so logging out on one device leaves the others signed in.
- A shared rate-limit store (Redis) for running more than one API instance.
- Dockerfile for the client and a CI workflow running all tests.
- Per-user time zone stored on the profile; CSV/PDF export for doctor visits.
- Redis report cache and the BullMQ reminder job from the bonus list.
