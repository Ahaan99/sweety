// Integration tests against a real PostgreSQL database.
// Skipped unless TEST_DATABASE_URL is set, e.g.
//   TEST_DATABASE_URL=postgres://sweety:sweety@localhost:5432/sweety_test npm test
// WARNING: the users and readings tables in that database are emptied.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const URL_ = process.env.TEST_DATABASE_URL;
const opts = { skip: !URL_ && 'set TEST_DATABASE_URL to run API tests' };
let server, base, pool;

before(async () => {
  if (!URL_) return;
  process.env.DATABASE_URL = URL_;
  process.env.JWT_SECRET = 'test-secret';
  ({ pool } = await import('../src/db.js'));
  const { createApp } = await import('../src/app.js');
  await pool.query(fs.readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
  await pool.query('TRUNCATE readings, users RESTART IDENTITY CASCADE');
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}/api`;
});
after(async () => {
  server?.close();
  await pool?.end();
});

async function call(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}
const register = async (name, email) =>
  (await call('POST', '/auth/register', { name, email, password: 'Secret123' })).body.token;

test('register stores a bcrypt hash and login works', opts, async () => {
  const token = await register('Asha', 'asha@example.com');
  assert.ok(token);
  const { rows } = await pool.query("SELECT password_hash FROM users WHERE email='asha@example.com'");
  assert.ok(rows[0].password_hash.startsWith('$2'));
  assert.notEqual(rows[0].password_hash, 'Secret123');
  assert.equal((await call('POST', '/auth/login', { email: 'asha@example.com', password: 'Secret123' })).status, 200);
  assert.equal((await call('POST', '/auth/login', { email: 'asha@example.com', password: 'wrong' })).status, 401);
  assert.equal((await call('POST', '/auth/register', { name: 'A', email: 'asha@example.com', password: 'Secret123' })).status, 409);
});

test('reading validation rules return the specified messages', opts, async () => {
  const t = await register('Ben', 'ben@example.com');
  const add = (b) => call('POST', '/readings', b, t);
  const day = '2025-03-10';
  assert.equal((await add({ date: day, slot: 'lunch', value: '' })).body.error, 'Please enter a glucose value.');
  assert.equal((await add({ date: day, slot: 'lunch', value: 39 })).body.error, 'Value must be between 40 and 600 mg/dl.');
  assert.equal((await add({ date: '2999-01-01', slot: 'lunch', value: 100 })).body.error, 'Date cannot be in the future.');
  assert.equal((await add({ date: 'not-a-date', slot: 'lunch', value: 100 })).status, 422); // not a 500
  assert.equal((await add({ date: day, slot: 'lunch', value: 120 })).status, 201);
  assert.equal((await add({ date: day, slot: 'lunch', value: 130 })).body.error, 'You already have an After lunch reading for this date.');
  for (const slot of ['morning', 'breakfast', 'dinner']) await add({ date: day, slot, value: 100 });
  assert.equal((await add({ date: day, slot: 'morning', value: 100 })).body.error, 'You can add only 4 readings per day.');
});

test('users only see and change their own readings', opts, async () => {
  const a = await register('Cy', 'cy@example.com');
  const b = await register('Di', 'di@example.com');
  const created = await call('POST', '/readings', { date: '2025-03-11', slot: 'morning', value: 99 }, a);
  const id = created.body.id;
  assert.equal((await call('GET', '/readings', null, b)).body.total, 0);
  assert.equal((await call('PUT', `/readings/${id}`, { date: '2025-03-11', slot: 'morning', value: 150 }, b)).status, 404);
  assert.equal((await call('DELETE', `/readings/${id}`, null, b)).status, 404);
  assert.equal((await call('DELETE', '/readings/abc', null, a)).status, 404);
  assert.equal((await call('GET', '/readings', null)).status, 401);
  // owner can edit (without clashing with itself) and delete
  assert.equal((await call('PUT', `/readings/${id}`, { date: '2025-03-11', slot: 'morning', value: 101 }, a)).body.value, 101);
  assert.equal((await call('DELETE', `/readings/${id}`, null, a)).status, 204);
});

test('reports use the right ranges and maths', opts, async () => {
  const t = await register('Eve', 'eve@example.com');
  const rows = [
    ['2025-10-15', 'morning', 100], ['2025-10-15', 'lunch', 140], ['2025-10-03', 'dinner', 200],
    ['2025-09-10', 'morning', 90], ['2025-09-20', 'lunch', 110],
  ];
  for (const [date, slot, value] of rows) await call('POST', '/readings', { date, slot, value }, t);
  const r = (await call('GET', '/reports?date=2025-10-15', null, t)).body;
  assert.deepEqual([r.daily.count, r.daily.highest, r.daily.lowest, r.daily.average], [2, 140, 100, 120]);
  assert.equal(r.daily.items.length, 2);
  assert.deepEqual([r.monthToDate.from, r.monthToDate.to, r.monthToDate.count, r.monthToDate.average], ['2025-10-01', '2025-10-15', 3, 146.7]);
  assert.deepEqual([r.monthly.from, r.monthly.to, r.monthly.count, r.monthly.average], ['2025-09-01', '2025-09-30', 2, 100]);
  const empty = (await call('GET', '/reports?date=2025-01-15', null, t)).body;
  assert.deepEqual([empty.daily.count, empty.daily.average], [0, null]);
  assert.equal((await call('GET', '/reports?date=2999-01-01', null, t)).body.error, 'Date cannot be in the future.');
});

test('GET /readings paginates and filters by range', opts, async () => {
  const t = await register('Fay', 'fay@example.com');
  for (let d = 1; d <= 5; d++) await call('POST', '/readings', { date: `2025-04-0${d}`, slot: 'morning', value: 100 + d }, t);
  const p1 = (await call('GET', '/readings?page=1&limit=2', null, t)).body;
  assert.deepEqual([p1.items.length, p1.total], [2, 5]);
  assert.equal(p1.items[0].date, '2025-04-05'); // newest first
  const range = (await call('GET', '/readings?from=2025-04-02&to=2025-04-04', null, t)).body;
  assert.equal(range.total, 3);
});
