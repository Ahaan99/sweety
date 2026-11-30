import express from 'express';
import cors from 'cors';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';
import { validateReading, reportRanges, summarize, resolveToday, isRealDate, SLOTS } from './rules.js';

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const todayFor = (req) => resolveToday(req.get('x-client-date'));
const validId = (v) => Number.isInteger(Number(v)) && Number(v) > 0;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLOT_ORDER = "array_position(ARRAY['morning','breakfast','lunch','dinner'], slot)";
const bad = (res, error, field, status = 400) => res.status(status).json({ error, field });
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const toReading = (r) => ({ id: r.id, date: r.reading_date, slot: r.slot, value: r.value });
const sign = (u) => jwt.sign({ id: u.id }, SECRET, { expiresIn: '7d' });
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });

function auth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  try {
    req.userId = jwt.verify(token, SECRET).id;
    next();
  } catch {
    bad(res, 'Please log in again.', null, 401);
  }
}

async function readingsOn(userId, date, excludeId = null) {
  const { rows } = await pool.query(
    'SELECT id, reading_date, slot, value FROM readings WHERE user_id=$1 AND reading_date=$2 AND id <> COALESCE($3,-1)',
    [userId, date, excludeId]
  );
  return rows.map(toReading);
}

export function createApp() {
  const app = express();
  app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
  app.use(express.json());

  // ---------- Auth ----------
  app.post('/api/auth/register', wrap(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!name) return bad(res, 'Please enter your name.', 'name');
    if (!EMAIL_RE.test(email)) return bad(res, 'Please enter a valid email address.', 'email');
    if (password.length < 8) return bad(res, 'Password must be at least 8 characters.', 'password');
    const hash = await bcrypt.hash(password, 10);
    try {
      const { rows } = await pool.query(
        'INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) RETURNING id, name, email',
        [name, email, hash]
      );
      res.status(201).json({ token: sign(rows[0]), user: publicUser(rows[0]) });
    } catch (e) {
      if (e.code === '23505') return bad(res, 'An account with this email already exists.', 'email', 409);
      throw e;
    }
  }));

  app.post('/api/auth/login', wrap(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const { rows } = await pool.query('SELECT * FROM users WHERE email=$1', [email]);
    const user = rows[0];
    const ok = user && (await bcrypt.compare(String(req.body.password || ''), user.password_hash));
    if (!ok) return bad(res, 'Email or password is incorrect.', null, 401);
    res.json({ token: sign(user), user: publicUser(user) });
  }));

  app.get('/api/auth/me', auth, wrap(async (req, res) => {
    const { rows } = await pool.query('SELECT id, name, email FROM users WHERE id=$1', [req.userId]);
    if (!rows[0]) return bad(res, 'Please log in again.', null, 401);
    res.json({ user: rows[0] });
  }));

  // ---------- Readings (always scoped to the logged-in user) ----------
  app.get('/api/readings', auth, wrap(async (req, res) => {
    const { date, from, to } = req.query;
    for (const [field, v] of Object.entries({ date, from, to })) {
      if (v !== undefined && !isRealDate(v)) return bad(res, 'Please choose a valid date.', field);
    }
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit) || 20));
    const params = [req.userId];
    let where = 'user_id=$1';
    const add = (sql, v) => { params.push(v); where += ` AND ${sql}$${params.length}`; };
    if (date) add('reading_date=', date);
    if (from) add('reading_date>=', from);
    if (to) add('reading_date<=', to);
    const total = (await pool.query(`SELECT COUNT(*)::int AS n FROM readings WHERE ${where}`, params)).rows[0].n;
    params.push(limit, (page - 1) * limit);
    const { rows } = await pool.query(
      `SELECT id, reading_date, slot, value FROM readings WHERE ${where}
       ORDER BY reading_date DESC, ${SLOT_ORDER} LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json({ items: rows.map(toReading), page, limit, total });
  }));

  async function save(req, res, id = null) {
    const { date, slot, value } = req.body;
    // An invalid date is rejected by validateReading; don't send it to Postgres.
    const others = isRealDate(date) ? await readingsOn(req.userId, date, id) : [];
    const result = validateReading({ date, slot, value }, others, todayFor(req));
    if (!result.ok) return bad(res, result.message, result.field, 422);
    try {
      const { rows } = id
        ? await pool.query(
            'UPDATE readings SET reading_date=$1, slot=$2, value=$3 WHERE id=$4 AND user_id=$5 RETURNING id, reading_date, slot, value',
            [date, slot, result.value, id, req.userId])
        : await pool.query(
            'INSERT INTO readings (reading_date, slot, value, user_id) VALUES ($1,$2,$3,$4) RETURNING id, reading_date, slot, value',
            [date, slot, result.value, req.userId]);
      if (!rows[0]) return bad(res, 'Reading not found.', null, 404);
      res.status(id ? 200 : 201).json(toReading(rows[0]));
    } catch (e) {
      if (e.code === '23505') return bad(res, `You already have a ${SLOTS[slot]} reading for this date.`, 'slot', 422);
      throw e;
    }
  }
  app.post('/api/readings', auth, wrap((req, res) => save(req, res)));
  app.put('/api/readings/:id', auth, wrap((req, res) =>
    validId(req.params.id) ? save(req, res, Number(req.params.id)) : bad(res, 'Reading not found.', null, 404)));

  app.delete('/api/readings/:id', auth, wrap(async (req, res) => {
    if (!validId(req.params.id)) return bad(res, 'Reading not found.', null, 404);
    const { rowCount } = await pool.query('DELETE FROM readings WHERE id=$1 AND user_id=$2', [req.params.id, req.userId]);
    if (!rowCount) return bad(res, 'Reading not found.', null, 404);
    res.status(204).end();
  }));

  // ---------- Reports ----------
  app.get('/api/reports', auth, wrap(async (req, res) => {
    const today = todayFor(req);
    const date = req.query.date || today;
    if (!isRealDate(date)) return bad(res, 'Please choose a valid date.', 'date');
    if (date > today) return bad(res, 'Date cannot be in the future.', 'date');
    const ranges = reportRanges(date);
    const { rows } = await pool.query(
      `SELECT id, reading_date, slot, value FROM readings
       WHERE user_id=$1 AND reading_date BETWEEN $2 AND $3 ORDER BY reading_date, ${SLOT_ORDER}`,
      [req.userId, ranges.monthly.from, date]
    );
    const all = rows.map(toReading);
    const make = ({ from, to }) => {
      const items = all.filter((r) => r.date >= from && r.date <= to);
      return { from, to, ...summarize(items.map((r) => r.value)), items };
    };
    const { items: _a, ...monthToDate } = make(ranges.monthToDate);
    const { items: _b, ...monthly } = make(ranges.monthly);
    res.json({ date, daily: make(ranges.daily), monthToDate, monthly });
  }));

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  });
  return app;
}
