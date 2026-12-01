import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';

const good = {
  JWT_SECRET: 'k9Qe2mXv7Lr4Tz8Wb1Nc6Hd3Gf5Js0PaYu', // 34 characters, test only
  DATABASE_URL: 'postgres://user:pw@127.0.0.1:5432/db',
};

test('a complete environment loads with safe defaults', () => {
  const config = loadConfig(good);
  assert.equal(config.host, '127.0.0.1');
  assert.equal(config.port, 4000);
  assert.deepEqual(config.clientOrigins, []);
  assert.equal(config.cookieSecure, false);
  assert.equal(config.trustProxy, 0);
});

test('the session secret must be set, long and not a placeholder', () => {
  assert.throws(() => loadConfig({ ...good, JWT_SECRET: undefined }), /JWT_SECRET is not set/);
  assert.throws(() => loadConfig({ ...good, JWT_SECRET: 'short' }), /at least 32 characters/);
  for (const placeholder of ['replace-with-a-long-random-string', 'change-me-for-anything-beyond-local-use']) {
    assert.throws(() => loadConfig({ ...good, JWT_SECRET: placeholder }), /not a placeholder/);
  }
});

test('the database URL is required', () => {
  assert.throws(() => loadConfig({ ...good, DATABASE_URL: '' }), /DATABASE_URL is not set/);
});

test('production turns on HTTPS-only cookies unless told otherwise', () => {
  assert.equal(loadConfig({ ...good, NODE_ENV: 'production' }).cookieSecure, true);
  assert.equal(loadConfig({ ...good, NODE_ENV: 'production', COOKIE_SECURE: 'false' }).cookieSecure, false);
  assert.throws(() => loadConfig({ ...good, COOKIE_SECURE: 'yes' }), /COOKIE_SECURE/);
});

test('allowed origins must be exact origins', () => {
  const config = loadConfig({ ...good, CLIENT_ORIGIN: 'http://localhost:5173, https://app.example.com' });
  assert.deepEqual(config.clientOrigins, ['http://localhost:5173', 'https://app.example.com']);
  for (const bad of ['*', 'localhost:5173', 'https://app.example.com/', 'https://app.example.com/path']) {
    assert.throws(() => loadConfig({ ...good, CLIENT_ORIGIN: bad }), /CLIENT_ORIGIN/);
  }
});

test('numeric settings are range checked', () => {
  assert.equal(loadConfig({ ...good, PORT: '8080', TRUST_PROXY: '1' }).port, 8080);
  assert.throws(() => loadConfig({ ...good, PORT: '70000' }), /PORT/);
  assert.throws(() => loadConfig({ ...good, TRUST_PROXY: 'true' }), /TRUST_PROXY/);
});
