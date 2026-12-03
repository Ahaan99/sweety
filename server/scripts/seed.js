// Creates (or resets) one demo account with sample readings, so the app can be tried without typing data in.
// It only runs when asked ("npm run seed") and only touches the demo account.
import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { pool } from '../src/db.js';
import { buildDemoReadings, DEMO_DAYS } from './demo-data.js';

const DEMO_EMAIL = 'demo@sweety.local';
const DEMO_NAME = 'Demo Patient';
const BCRYPT_ROUNDS = 12; // same cost as accounts created through the API

async function seed() {
  // A new random password on every run, so the repository never contains a working login.
  const password = randomBytes(9).toString('base64url');
  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const readings = buildDemoReadings();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Raising token_version signs out any session opened with the previous demo password.
    const { rows } = await client.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE
         SET name = EXCLUDED.name,
             password_hash = EXCLUDED.password_hash,
             token_version = users.token_version + 1
       RETURNING id`,
      [DEMO_NAME, DEMO_EMAIL, hash]
    );
    const userId = rows[0].id;
    await client.query('DELETE FROM readings WHERE user_id = $1', [userId]);
    await client.query(
      `INSERT INTO readings (user_id, reading_date, slot, value)
       SELECT $1, t.reading_date::date, t.slot, t.value
       FROM unnest($2::text[], $3::text[], $4::int[]) AS t(reading_date, slot, value)`,
      [userId, readings.map((r) => r.date), readings.map((r) => r.slot), readings.map((r) => r.value)]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  console.log(`Demo account ready with ${readings.length} sample readings over the last ${DEMO_DAYS} days.`);
  console.log(`  Email:    ${DEMO_EMAIL}`);
  console.log(`  Password: ${password}`);
  console.log('Run "npm run seed" again to reset the demo account and get a new password.');
}

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed: NODE_ENV is "production". The demo account is for local use only.');
  process.exitCode = 1;
} else if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Run "npm run setup" first, or see server/.env.example.');
  process.exitCode = 1;
} else {
  try {
    await seed();
  } catch (err) {
    console.error(`Seeding failed: ${err.message || err.code}`);
    console.error('Check that the database is running and that "npm run db:init" has been run.');
    process.exitCode = 1;
  }
}
await pool.end();
