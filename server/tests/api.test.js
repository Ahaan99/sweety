// Integration tests against a real PostgreSQL database.
// Skipped unless TEST_DATABASE_URL is set, e.g.
//   TEST_DATABASE_URL=postgres://sweety:<password>@127.0.0.1:5432/sweety_test npm test
// WARNING: the users and readings tables in that database are emptied. Never point this at real data.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { once } from 'node:events';

const URL_ = process.env.TEST_DATABASE_URL;
const opts = { skip: !URL_ && 'set TEST_DATABASE_URL to run API tests' };
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'Secret123';
const OPEN = { windowMs: 60000, limit: 100000 };
const config = {
  isProd: false,
  jwtSecret: 'test-only-secret-0123456789-abcdefghijklmnop',
  databaseUrl: URL_,
  host: '127.0.0.1',
  port: 0,
  clientOrigins: [ORIGIN],
  cookieSecure: false,
  trustProxy: 0,
};
const servers = [];
let pool, createApp, SESSION_COOKIE, base;

async function start(limits = {}) {
  const app = createApp({ config, bcryptRounds: 4, limits: { api: OPEN, login: OPEN, register: OPEN, ...limits } });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}/api`;
}

before(async () => {
  if (!URL_) return;
  process.env.DATABASE_URL = URL_; // set before db.js loads, so a local .env can never redirect the tests
  ({ pool } = await import('../src/db.js'));
  ({ createApp, SESSION_COOKIE } = await import('../src/app.js'));
  await pool.query(fs.readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
  await pool.query('TRUNCATE readings, users RESTART IDENTITY CASCADE');
  base = await start();
});
after(async () => {
  for (const server of servers) server.close();
  await pool?.end();
});

/** A browser stand-in: remembers the session cookie between calls. Pass a header as null to leave it out. */
function client(root = base) {
  const self = {
    cookie: '',
    async call(method, path, body, headers = {}) {
      const all = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'sweety-web',
        ...(self.cookie && { Cookie: self.cookie }),
        ...headers,
      };
      for (const key of Object.keys(all)) if (all[key] === null) delete all[key];
      const hasBody = body !== undefined && body !== null;
      const res = await fetch(root + path, {
        method,
        headers: all,
        body: hasBody ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
      });
      const setCookie = res.headers.getSetCookie();
      for (const line of setCookie) {
        const pair = line.split(';')[0];
        if (pair.startsWith(`${SESSION_COOKIE}=`)) self.cookie = pair === `${SESSION_COOKIE}=` ? '' : pair;
      }
      const text = await res.text();
      return { status: res.status, headers: res.headers, setCookie, body: text ? JSON.parse(text) : null };
    },
  };
  return self;
}

async function signup(name, email, root) {
  const c = client(root);
  const res = await c.call('POST', '/auth/register', { name, email, password: PASSWORD });
  assert.equal(res.status, 201);
  return c;
}

test('register stores a bcrypt hash and login works', opts, async () => {
  const c = client();
  const created = await c.call('POST', '/auth/register', { name: 'Asha', email: 'asha@example.com', password: PASSWORD });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body, { user: { id: created.body.user.id, name: 'Asha', email: 'asha@example.com' } });
  const { rows } = await pool.query("SELECT password_hash FROM users WHERE email='asha@example.com'");
  assert.ok(rows[0].password_hash.startsWith('$2'));
  assert.notEqual(rows[0].password_hash, PASSWORD);
  const login = (password) => client().call('POST', '/auth/login', { email: 'asha@example.com', password });
  assert.equal((await login(PASSWORD)).status, 200);
  const wrong = await login('wrong');
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error, 'Email or password is incorrect.');
  const unknown = await client().call('POST', '/auth/login', { email: 'nobody@example.com', password: PASSWORD });
  assert.deepEqual([unknown.status, unknown.body.error], [401, 'Email or password is incorrect.']); // same answer as a wrong password
  assert.equal((await client().call('POST', '/auth/register', { name: 'A', email: 'asha@example.com', password: PASSWORD })).status, 409);
});

test('the session lives in an httpOnly cookie and is never returned to page scripts', opts, async () => {
  const c = client();
  const res = await c.call('POST', '/auth/register', { name: 'Gus', email: 'gus@example.com', password: PASSWORD });
  const cookie = res.setCookie.find((line) => line.startsWith(`${SESSION_COOKIE}=`));
  assert.match(cookie, /; HttpOnly/);
  assert.match(cookie, /; SameSite=Strict/);
  assert.match(cookie, /; Path=\/api/);
  assert.equal(JSON.stringify(res.body).includes('token'), false);
  assert.equal((await c.call('GET', '/auth/me')).body.user.email, 'gus@example.com');
  // The old header scheme is gone: a token outside the cookie is not accepted.
  const token = c.cookie.split('=')[1];
  assert.equal((await client().call('GET', '/auth/me', null, { Authorization: `Bearer ${token}` })).status, 401);
  // A token signed with another secret or tampered with is rejected.
  assert.equal((await client().call('GET', '/auth/me', null, { Cookie: `${SESSION_COOKIE}=${token.slice(0, -2)}xx` })).status, 401);
});

test('sign-up input is validated', opts, async () => {
  const register = (body) => client().call('POST', '/auth/register', body);
  const good = { name: 'Hal', email: 'hal@example.com', password: PASSWORD };
  const cases = [
    [{ ...good, name: '   ' }, 'name'],
    [{ ...good, name: 'x'.repeat(81) }, 'name'],
    [{ ...good, name: { first: 'Hal' } }, 'name'],
    [{ ...good, email: 'not-an-email' }, 'email'],
    [{ ...good, email: ['hal@example.com'] }, 'email'],
    [{ ...good, email: `${'a'.repeat(250)}@example.com` }, 'email'],
    [{ ...good, password: 'short' }, 'password'],
    [{ ...good, password: 'x'.repeat(73) }, 'password'],
    [{ ...good, password: 'Password123' }, 'password'], // on the common-password list
    [{ ...good, password: 12345678 }, 'password'],
  ];
  for (const [body, field] of cases) {
    const res = await register(body);
    assert.deepEqual([res.status, res.body.field], [400, field], JSON.stringify(body).slice(0, 60));
  }
  assert.equal((await register([])).status, 400);
  // Email is stored in lower case, so the same address in another case is the same account.
  assert.equal((await register({ ...good, email: 'Hal@Example.com' })).status, 201);
  assert.equal((await register({ ...good, email: 'hal@example.com' })).status, 409);
  assert.equal((await client().call('POST', '/auth/login', { email: 'HAL@EXAMPLE.COM', password: PASSWORD })).status, 200);
});

test('state-changing requests are protected against cross-site forgery', opts, async () => {
  const c = await signup('Ivy', 'ivy@example.com');
  const reading = { date: '2025-05-01', slot: 'morning', value: 100 };
  const noHeader = await c.call('POST', '/readings', reading, { 'X-Requested-With': null });
  assert.deepEqual([noHeader.status, noHeader.body.error], [403, 'This request is not allowed.']);
  assert.equal((await c.call('POST', '/readings', reading, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await c.call('POST', '/auth/logout', null, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await c.call('GET', '/readings')).body.total, 0); // nothing was written
  assert.equal((await c.call('POST', '/readings', reading, { Origin: ORIGIN })).status, 201);
});

test('only the configured origins get CORS access', opts, async () => {
  const allowed = await client().call('GET', '/health', null, { Origin: ORIGIN });
  assert.equal(allowed.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
  const other = await client().call('GET', '/health', null, { Origin: 'https://evil.example' });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
});

test('responses carry security headers and are never cached', opts, async () => {
  const res = await client().call('GET', '/health');
  assert.deepEqual([res.status, res.body], [200, { status: 'ok' }]);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
});

test('logging out revokes the session on the server', opts, async () => {
  const c = await signup('Jo', 'jo@example.com');
  const stolen = c.cookie;
  assert.equal((await c.call('GET', '/auth/me')).status, 200);
  assert.equal((await c.call('POST', '/auth/logout')).status, 204);
  assert.equal(c.cookie, ''); // the browser is told to drop it
  c.cookie = stolen; // ...and replaying the old cookie no longer works
  assert.equal((await c.call('GET', '/auth/me')).status, 401);
  assert.equal((await c.call('GET', '/readings')).status, 401);
  assert.equal((await client().call('POST', '/auth/logout')).status, 204); // harmless without a session
  assert.equal((await client().call('POST', '/auth/login', { email: 'jo@example.com', password: PASSWORD })).status, 200);
});

test('a session for a deleted account stops working', opts, async () => {
  const c = await signup('Kim', 'kim@example.com');
  await pool.query("DELETE FROM users WHERE email='kim@example.com'");
  assert.equal((await c.call('GET', '/readings')).status, 401);
  assert.equal((await c.call('POST', '/readings', { date: '2025-05-01', slot: 'morning', value: 100 })).status, 401);
});

test('repeated failed logins and sign-ups are rate limited', opts, async () => {
  const limited = await start({ login: { windowMs: 60000, limit: 3 }, register: { windowMs: 60000, limit: 2 } });
  await signup('Lee', 'lee@example.com', limited);
  const attempt = (password) => client(limited).call('POST', '/auth/login', { email: 'lee@example.com', password });
  for (let i = 0; i < 3; i++) assert.equal((await attempt('wrong-password')).status, 401);
  const blocked = await attempt(PASSWORD); // even the right password has to wait now
  assert.deepEqual([blocked.status, blocked.body.error], [429, 'Too many attempts. Please wait a few minutes and try again.']);
  const register = (n) => client(limited).call('POST', '/auth/register', { name: 'M', email: `m${n}@example.com`, password: PASSWORD });
  assert.equal((await register(1)).status, 201);
  assert.equal((await register(2)).status, 429);
});

test('reading validation rules return the specified messages', opts, async () => {
  const c = await signup('Ben', 'ben@example.com');
  const add = (b) => c.call('POST', '/readings', b);
  const day = '2025-03-10';
  assert.equal((await add({ date: day, slot: 'lunch', value: '' })).body.error, 'Please enter a glucose value.');
  assert.equal((await add({ date: day, slot: 'lunch', value: 39 })).body.error, 'Value must be between 40 and 600 mg/dl.');
  assert.equal((await add({ date: '2999-01-01', slot: 'lunch', value: 100 })).body.error, 'Date cannot be in the future.');
  assert.equal((await add({ date: 'not-a-date', slot: 'lunch', value: 100 })).status, 422); // not a 500
  assert.equal((await add({ date: '2025-13-01', slot: 'lunch', value: 100 })).body.error, 'Please choose a valid date.');
  assert.equal((await add({ date: day, slot: 'constructor', value: 100 })).body.error, 'Please choose a time slot.');
  for (const value of ['1e2', '0x64', [100], true, 99.5]) {
    assert.equal((await add({ date: day, slot: 'lunch', value })).status, 422, String(value));
  }
  assert.equal((await add([])).status, 422);
  assert.equal((await add({ date: day, slot: 'lunch', value: 120 })).status, 201);
  assert.equal((await add({ date: day, slot: 'lunch', value: 130 })).body.error, 'You already have an After lunch reading for this date.');
  for (const slot of ['morning', 'breakfast', 'dinner']) await add({ date: day, slot, value: 100 });
  assert.equal((await add({ date: day, slot: 'morning', value: 100 })).body.error, 'You can add only 4 readings per day.');
});

test('two simultaneous saves for the same slot cannot both succeed', opts, async () => {
  const c = await signup('Nia', 'nia@example.com');
  const reading = { date: '2025-06-01', slot: 'dinner', value: 150 };
  const results = await Promise.all([c.call('POST', '/readings', reading), c.call('POST', '/readings', reading)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 422]);
  assert.equal(results.find((r) => r.status === 422).body.error, 'You already have an After dinner reading for this date.');
  assert.equal((await c.call('GET', '/readings')).body.total, 1);
});

test('users only see and change their own readings', opts, async () => {
  const a = await signup('Cy', 'cy@example.com');
  const b = await signup('Di', 'di@example.com');
  const created = await a.call('POST', '/readings', { date: '2025-03-11', slot: 'morning', value: 99 });
  const id = created.body.id;
  assert.equal((await b.call('GET', '/readings')).body.total, 0);
  assert.equal((await b.call('PUT', `/readings/${id}`, { date: '2025-03-11', slot: 'morning', value: 150 })).status, 404);
  // Another user's reading is "not found" even when the request itself is invalid, so its existence is not revealed.
  assert.equal((await b.call('PUT', `/readings/${id}`, { date: '2025-03-11', slot: 'morning', value: 1 })).status, 404);
  assert.equal((await b.call('DELETE', `/readings/${id}`)).status, 404);
  assert.equal((await a.call('DELETE', '/readings/abc')).status, 404);
  assert.equal((await a.call('DELETE', '/readings/99999999999')).status, 404); // larger than the id column: not a 500
  assert.equal((await a.call('PUT', '/readings/0', { date: '2025-03-11', slot: 'morning', value: 99 })).status, 404);
  assert.equal((await client().call('GET', '/readings')).status, 401);
  assert.equal((await client().call('GET', '/reports')).status, 401);
  // owner can edit (without clashing with itself) and delete
  assert.equal((await a.call('PUT', `/readings/${id}`, { date: '2025-03-11', slot: 'morning', value: 101 })).body.value, 101);
  assert.equal((await a.call('DELETE', `/readings/${id}`)).status, 204);
});

test('reports use the right ranges and maths', opts, async () => {
  const c = await signup('Eve', 'eve@example.com');
  const rows = [
    ['2025-10-15', 'morning', 100], ['2025-10-15', 'lunch', 140], ['2025-10-03', 'dinner', 200],
    ['2025-09-10', 'morning', 90], ['2025-09-20', 'lunch', 110],
  ];
  for (const [date, slot, value] of rows) await c.call('POST', '/readings', { date, slot, value });
  const r = (await c.call('GET', '/reports?date=2025-10-15')).body;
  assert.deepEqual([r.daily.count, r.daily.highest, r.daily.lowest, r.daily.average], [2, 140, 100, 120]);
  assert.equal(r.daily.items.length, 2);
  assert.deepEqual([r.monthToDate.from, r.monthToDate.to, r.monthToDate.count, r.monthToDate.average], ['2025-10-01', '2025-10-15', 3, 146.7]);
  assert.deepEqual([r.monthly.from, r.monthly.to, r.monthly.count, r.monthly.average], ['2025-09-01', '2025-09-30', 2, 100]);
  const empty = (await c.call('GET', '/reports?date=2025-01-15')).body;
  assert.deepEqual([empty.daily.count, empty.daily.average], [0, null]);
  assert.equal((await c.call('GET', '/reports?date=2999-01-01')).body.error, 'Date cannot be in the future.');
  assert.equal((await c.call('GET', '/reports?date=2025-02-30')).status, 400);
  assert.equal((await c.call('GET', '/reports?date=2025-01-01&date=2025-01-02')).status, 400);
});

test('GET /readings paginates and filters by range', opts, async () => {
  const c = await signup('Fay', 'fay@example.com');
  for (let d = 1; d <= 5; d++) await c.call('POST', '/readings', { date: `2025-04-0${d}`, slot: 'morning', value: 100 + d });
  const p1 = (await c.call('GET', '/readings?page=1&limit=2')).body;
  assert.deepEqual([p1.items.length, p1.total], [2, 5]);
  assert.equal(p1.items[0].date, '2025-04-05'); // newest first
  const range = (await c.call('GET', '/readings?from=2025-04-02&to=2025-04-04')).body;
  assert.equal(range.total, 3);
  const far = await c.call('GET', '/readings?page=999999999999999&limit=999999');
  assert.deepEqual([far.status, far.body.items.length, far.body.limit], [200, 0, 500]);
  assert.equal((await c.call('GET', '/readings?from=yesterday')).status, 400);
  assert.equal((await c.call('GET', "/readings?date=2025-04-01'%20OR%201=1--")).status, 400);
});

test('malformed and oversized requests get a clean JSON error', opts, async () => {
  const c = await signup('Oz', 'oz@example.com');
  const broken = await c.call('POST', '/auth/login', '{"email": ');
  assert.deepEqual([broken.status, broken.body.error], [400, 'The request body is not valid JSON.']);
  const huge = await c.call('POST', '/readings', { date: '2025-01-01', slot: 'lunch', value: 100, note: 'x'.repeat(20000) });
  assert.equal(huge.status, 413);
  const missing = await c.call('GET', '/nothing-here');
  assert.deepEqual([missing.status, missing.body.error], [404, 'Not found.']);
});
