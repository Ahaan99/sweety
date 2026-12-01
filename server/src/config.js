import 'dotenv/config';

// Values that ship in examples or older versions of this project. Never accepted as a secret.
const PLACEHOLDER_SECRETS = [
  'replace-with-a-long-random-string',
  'change-me-for-anything-beyond-local-use',
  'dev-secret-change-me',
];
const MIN_SECRET_LENGTH = 32;

function fail(message) {
  throw new Error(
    `Configuration error: ${message} Run "npm run setup" in server/ to generate a local .env, or see server/.env.example.`
  );
}

function parseOrigins(raw) {
  return String(raw || '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      let origin = null;
      try {
        origin = new URL(entry).origin;
      } catch {
        origin = null;
      }
      if (origin !== entry) {
        fail(`CLIENT_ORIGIN entry "${entry}" must be an origin such as https://app.example.com (no path or trailing slash).`);
      }
      return entry;
    });
}

function parseBoolean(name, raw, fallback) {
  if (raw === undefined || raw === '') return fallback;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fail(`${name} must be "true" or "false".`);
}

function parseInteger(name, raw, fallback, min, max) {
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) fail(`${name} must be a whole number between ${min} and ${max}.`);
  return n;
}

/** Reads and validates the environment. Throws instead of falling back to unsafe defaults. */
export function loadConfig(env = process.env) {
  const jwtSecret = env.JWT_SECRET || '';
  if (!jwtSecret) fail('JWT_SECRET is not set.');
  if (jwtSecret.length < MIN_SECRET_LENGTH || PLACEHOLDER_SECRETS.includes(jwtSecret)) {
    fail(`JWT_SECRET must be a random value of at least ${MIN_SECRET_LENGTH} characters, not a placeholder.`);
  }
  if (!env.DATABASE_URL) fail('DATABASE_URL is not set.');

  const isProd = env.NODE_ENV === 'production';
  return {
    isProd,
    jwtSecret,
    databaseUrl: env.DATABASE_URL,
    host: env.HOST || '127.0.0.1',
    port: parseInteger('PORT', env.PORT, 4000, 1, 65535),
    clientOrigins: parseOrigins(env.CLIENT_ORIGIN),
    // Session cookies are HTTPS-only in production unless explicitly turned off for a local HTTP setup.
    cookieSecure: parseBoolean('COOKIE_SECURE', env.COOKIE_SECURE, isProd),
    // Number of reverse proxies in front of the API, so rate limits see the real client address.
    trustProxy: parseInteger('TRUST_PROXY', env.TRUST_PROXY, 0, 0, 10),
  };
}
