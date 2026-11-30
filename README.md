# Sweety — Blood Glucose Tracker

A small full-stack app where a patient records up to 4 blood glucose readings a day and views daily, month-to-date and previous-month reports.

**Stack:** Node.js + Express · PostgreSQL · React (Vite). Passwords hashed with bcrypt, auth via JWT.

## Requirements
Node.js 20+ and PostgreSQL 14+ (or Docker for the database).

## 1. Install
```bash
cd server && npm install
cd ../client && npm install
```

## 2. Set up the database
**Option A – Docker (easiest):** from the repo root
```bash
docker compose up -d db
```
**Option B – local PostgreSQL:** create a database and user, then put their connection string in `server/.env`:
```bash
createdb sweety
```

Then:
```bash
cd server
cp .env.example .env     # edit DATABASE_URL / JWT_SECRET if needed
npm run db:init          # creates the tables
npm run seed             # demo user + ~75 days of realistic readings
```
Demo login: `demo@sweety.app` / `Demo@1234`

## 3. Run
```bash
cd server && npm run dev   # API on http://localhost:4000
cd client && npm run dev   # app on http://localhost:5173 (proxies /api to the API)
```
Everything in Docker instead (database + API): `docker compose up -d --build`, then run only the client.

## 4. Tests
```bash
cd server && npm test        # unit tests (no database needed)
cd client && npm test        # React Testing Library tests for the reading form
```
API integration tests need a throw-away database; they are skipped otherwise:
```bash
cd server
TEST_DATABASE_URL=postgres://sweety:sweety@localhost:5432/sweety_test npm test
```
(`createdb sweety_test` first. The `users` and `readings` tables in that database are emptied.)

| Test file | What it covers |
|---|---|
| `server/tests/rules.test.js` | every validation rule and message, report date ranges (incl. January → December and leap-year February), average rounding, empty state, client-date handling |
| `server/tests/api.test.js` | bcrypt hashing, login, duplicate email, validation over HTTP, users cannot see/edit/delete each other's readings, report numbers, pagination and range filter |
| `client/src/ReadingModal.test.jsx` | form validation messages, successful save, server error display |

## API
| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | returns `{ token, user }` |
| GET | `/api/auth/me` | current user |
| GET | `/api/readings?page=1&limit=20` | own readings, newest first. Optional `date`, `from`, `to` filters; `limit` up to 500 |
| POST / PUT / DELETE | `/api/readings[/:id]` | validated server-side (422 with `error` + `field`) |
| GET | `/api/reports?date=YYYY-MM-DD` | daily (with readings), month-to-date, previous month |

## Project layout
```
server/  src/rules.js    pure business rules (validation, ranges, summary)
         src/app.js      Express routes
         sql/schema.sql  tables, constraints, index
         scripts/        init-db.js, seed.js
client/  src/Auth.jsx, Dashboard.jsx, ReadingModal.jsx, components/
```
Rules are enforced in three places: the form (instant feedback), the API (`rules.js`) and the database (`CHECK` and `UNIQUE (user_id, reading_date, slot)` constraints).

## Notes
**Assumptions**
- "Today" for the future-date rule is the browser's local date, sent as `X-Client-Date` and trusted only if within one day of the server's date; otherwise the server's date is used. This stops users in other time zones being told today is "in the future".
- Editing validates against the user's *other* readings, so changing a reading never conflicts with itself.
- If a day already has 4 readings, the "maximum 4" message wins over "slot already used".
- "Monthly" is the whole calendar month before the selected date's month.
- Colour hints (below 70, 70–180, above 180 mg/dl) are only a visual guide, not medical advice.
- Passwords need 8+ characters; tokens last 7 days and are kept in `localStorage` (simple, but not the most XSS-resistant option).

**Bonus tasks included:** pagination on `GET /api/readings`, line chart of the month (custom SVG, no chart library), `docker-compose.yml` (PostgreSQL + API), frontend tests with React Testing Library.
**Not done:** Redis caching, BullMQ reminder job, doctor role.

**With more time**
- Refresh tokens / httpOnly cookies and login rate limiting.
- Dockerfile for the client and a CI workflow running all tests.
- Per-user time zone stored on the profile; CSV/PDF export for doctor visits.
- Redis report cache and the BullMQ reminder job from the bonus list.
