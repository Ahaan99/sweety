import { randomUUID } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';
import { loadConfig } from './config.js';
import {
  validateReading, duplicateSlotMessage, reportRanges, summarize, resolveToday, isRealDate,
} from './rules.js';

export const SESSION_COOKIE = 'sweety_session';
// A browser cannot add a custom header to a cross-site form post, and a cross-origin
// fetch that adds one needs a CORS preflight, which only the allowed origins pass.
export const CSRF_HEADER = 'X-Requested-With';
export const CSRF_VALUE = 'sweety-web';

const SESSION_DAYS = 7;
const JWT_ALGORITHM = 'HS256';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const BCRYPT_ROUNDS = 12;
const BCRYPT_MAX_BYTES = 72; // bcrypt ignores everything after 72 bytes
const MAX_NAME_LENGTH = 80;
const MAX_EMAIL_LENGTH = 254;
const MAX_ID = 2147483647; // readings.id is a 32-bit SERIAL
const MAX_PAGE = 100000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// The passwords attackers try first. Compared in lower case.
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', '12345678', '123456789', '1234567890',
  '11111111', '00000000', '87654321', 'qwertyui', 'qwerty123', 'qwertyuiop', '1q2w3e4r', '1qaz2wsx',
  'iloveyou', 'sunshine1', 'football', 'baseball', 'superman', 'trustno1', 'welcome1', 'welcome123',
  'admin123', 'administrator', 'letmein1', 'letmein123', 'abcd1234', 'abc12345', 'changeme', 'demo@1234',
]);
const SLOT_ORDER = "array_position(ARRAY['morning','breakfast','lunch','dinner'], slot)";

const MINUTE = 60 * 1000;
const DEFAULT_LIMITS = {
  api: { windowMs: MINUTE, limit: 300 }, // every route, per address
  login: { windowMs: 15 * MINUTE, limit: 10 }, // failed attempts, per address and per email
  register: { windowMs: 60 * MINUTE, limit: 10 }, // sign-up attempts, per address
};

const bad = (res, error, field, status = 400) => res.status(status).json({ error, field });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const text = (v) => (typeof v === 'string' ? v : '');
const bodyOf = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});
const normalEmail = (v) => text(v).trim().toLowerCase();
const validId = (v) => /^[1-9]\d{0,9}$/.test(v) && Number(v) <= MAX_ID;
const toReading = (r) => ({ id: r.id, date: r.reading_date, slot: r.slot, value: r.value });
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });

function readCookie(req, name) {
  for (const part of text(req.headers.cookie).split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

async function readingsOn(userId, date, excludeId = null) {
  const { rows } = await pool.query(
    'SELECT id, reading_date, slot, value FROM readings WHERE user_id=$1 AND reading_date=$2 AND id <> COALESCE($3,-1)',
    [userId, date, excludeId]
  );
  return rows.map(toReading);
}

/**
 * @param options.config        validated configuration (defaults to the environment)
 * @param options.limits        overrides for DEFAULT_LIMITS
 * @param options.bcryptRounds  bcrypt cost factor
 */
export function createApp(options = {}) {
  const config = options.config ?? loadConfig();
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const rounds = options.bcryptRounds ?? BCRYPT_ROUNDS;
  // Checked when the email is unknown, so both login outcomes cost one bcrypt comparison.
  const decoyHash = bcrypt.hash(randomUUID(), rounds);
  const allowedOrigins = new Set(config.clientOrigins);
  const todayFor = (req) => resolveToday(req.get('x-client-date'));

  const limiter = ({ windowMs, limit }, extra = {}) => rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => bad(res, 'Too many attempts. Please wait a few minutes and try again.', null, 429),
    ...extra,
  });

  // ---------- Sessions: a signed token in an httpOnly cookie, never exposed to page scripts ----------
  const cookieOptions = { httpOnly: true, secure: config.cookieSecure, sameSite: 'strict', path: '/api' };
  const startSession = (res, user) => {
    const token = jwt.sign({ id: user.id, tv: user.token_version }, config.jwtSecret, {
      algorithm: JWT_ALGORITHM,
      expiresIn: `${SESSION_DAYS}d`,
    });
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_DAYS * 24 * 60 * MINUTE });
  };
  const endSession = (res) => res.clearCookie(SESSION_COOKIE, cookieOptions);
  const readSession = (req) => {
    try {
      const claims = jwt.verify(readCookie(req, SESSION_COOKIE), config.jwtSecret, { algorithms: [JWT_ALGORITHM] });
      return Number.isInteger(claims.id) && Number.isInteger(claims.tv) ? claims : null;
    } catch {
      return null;
    }
  };
  const unauthorized = (res) => {
    endSession(res);
    return bad(res, 'Please log in again.', null, 401);
  };

  const auth = wrap(async (req, res, next) => {
    const claims = readSession(req);
    if (!claims) return unauthorized(res);
    const { rows } = await pool.query('SELECT id, name, email, token_version FROM users WHERE id=$1', [claims.id]);
    const user = rows[0];
    // token_version changes on logout, which invalidates every session issued before it.
    if (!user || user.token_version !== claims.tv) return unauthorized(res);
    req.user = user;
    req.userId = user.id;
    return next();
  });

  function csrfGuard(req, res, next) {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    const originAllowed = !origin || allowedOrigins.has(origin) || origin === `${req.protocol}://${req.get('host')}`;
    if (!originAllowed || req.get(CSRF_HEADER) !== CSRF_VALUE) {
      return bad(res, 'This request is not allowed.', null, 403);
    }
    return next();
  }

  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    referrerPolicy: { policy: 'no-referrer' },
  }));
  if (allowedOrigins.size) {
    app.use(cors({
      origin: [...allowedOrigins],
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      allowedHeaders: ['Content-Type', CSRF_HEADER, 'X-Client-Date'],
      maxAge: 600,
    }));
  }
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store'); // health data must not sit in shared or browser caches
    next();
  });
  app.use(limiter(limits.api));
  app.use(csrfGuard);
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', wrap(async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  }));

  // ---------- Auth ----------
  app.post('/api/auth/register', limiter(limits.register), wrap(async (req, res) => {
    const body = bodyOf(req);
    const name = text(body.name).trim();
    const email = normalEmail(body.email);
    const password = text(body.password);
    if (!name) return bad(res, 'Please enter your name.', 'name');
    if (name.length > MAX_NAME_LENGTH) return bad(res, `Name must be ${MAX_NAME_LENGTH} characters or fewer.`, 'name');
    if (email.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(email)) return bad(res, 'Please enter a valid email address.', 'email');
    if (password.length < 8) return bad(res, 'Password must be at least 8 characters.', 'password');
    if (Buffer.byteLength(password) > BCRYPT_MAX_BYTES) return bad(res, `Password must be ${BCRYPT_MAX_BYTES} characters or fewer.`, 'password');
    if (COMMON_PASSWORDS.has(password.toLowerCase())) return bad(res, 'This password is too common. Please choose another.', 'password');
    const hash = await bcrypt.hash(password, rounds);
    try {
      const { rows } = await pool.query(
        'INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) RETURNING id, name, email, token_version',
        [name, email, hash]
      );
      startSession(res, rows[0]);
      return res.status(201).json({ user: publicUser(rows[0]) });
    } catch (e) {
      if (e.code === '23505') return bad(res, 'An account with this email already exists.', 'email', 409);
      throw e;
    }
  }));

  app.post(
    '/api/auth/login',
    limiter(limits.login, { skipSuccessfulRequests: true }),
    limiter(limits.login, {
      skipSuccessfulRequests: true,
      keyGenerator: (req) => `email:${normalEmail(bodyOf(req).email).slice(0, MAX_EMAIL_LENGTH)}`,
    }),
    wrap(async (req, res) => {
      const body = bodyOf(req);
      const { rows } = await pool.query(
        'SELECT id, name, email, password_hash, token_version FROM users WHERE email=$1',
        [normalEmail(body.email)]
      );
      const user = rows[0];
      const matches = await bcrypt.compare(text(body.password), user ? user.password_hash : await decoyHash);
      if (!user || !matches) return bad(res, 'Email or password is incorrect.', null, 401);
      startSession(res, user);
      return res.json({ user: publicUser(user) });
    })
  );

  app.post('/api/auth/logout', wrap(async (req, res) => {
    const claims = readSession(req);
    if (claims) {
      await pool.query('UPDATE users SET token_version = token_version + 1 WHERE id=$1 AND token_version=$2', [claims.id, claims.tv]);
    }
    endSession(res);
    res.status(204).end();
  }));

  app.get('/api/auth/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

  // ---------- Readings (always scoped to the logged-in user) ----------
  app.get('/api/readings', auth, wrap(async (req, res) => {
    const { date, from, to } = req.query;
    for (const [field, v] of Object.entries({ date, from, to })) {
      if (v !== undefined && !isRealDate(v)) return bad(res, 'Please choose a valid date.', field);
    }
    const page = Math.min(MAX_PAGE, Math.max(1, parseInt(req.query.page, 10) || 1));
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 20));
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
    return res.json({ items: rows.map(toReading), page, limit, total });
  }));

  async function save(req, res, id = null) {
    const { date, slot, value } = bodyOf(req);
    if (id) {
      const owned = await pool.query('SELECT 1 FROM readings WHERE id=$1 AND user_id=$2', [id, req.userId]);
      if (!owned.rowCount) return bad(res, 'Reading not found.', null, 404);
    }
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
      return res.status(id ? 200 : 201).json(toReading(rows[0]));
    } catch (e) {
      // Two requests for the same slot arrived together; the UNIQUE constraint decided.
      if (e.code === '23505') return bad(res, duplicateSlotMessage(slot), 'slot', 422);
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
    return res.status(204).end();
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
    return res.json({ date, daily: make(ranges.daily), monthToDate, monthly });
  }));

  app.use('/api', (_req, res) => bad(res, 'Not found.', null, 404));

  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return bad(res, 'The request body is not valid JSON.', null, 400);
    if (err.type === 'entity.too.large') return bad(res, 'The request is too large.', null, 413);
    if (err.status >= 400 && err.status < 500) return bad(res, 'The request could not be processed.', null, err.status);
    console.error(err);
    return res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  });
  return app;
}
