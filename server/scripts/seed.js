import bcrypt from 'bcrypt';
import { pool } from '../src/db.js';
import { todayStr } from '../src/rules.js';

// Realistic demo history: fasting ~100-115, post-meal rises, weekend bumps,
// a few lows/spikes and some forgotten readings. Deterministic (seeded).
function rng(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = rng(20261130);
const g = () => { let s = 0; for (let i = 0; i < 4; i++) s += rnd(); return (s - 2) * 1.73; };
const slots = ['morning', 'breakfast', 'lunch', 'dinner'];
const opens = [6, 9, 14, 20];

const EMAIL = 'demo@sweety.app';
const hash = await bcrypt.hash('Demo@1234', 10);
const { rows } = await pool.query(
  `INSERT INTO users (name, email, password_hash) VALUES ('Demo Patient', $1, $2)
   ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash RETURNING id`,
  [EMAIL, hash]
);
const userId = rows[0].id;
await pool.query('DELETE FROM readings WHERE user_id=$1', [userId]);

let count = 0;
for (let back = 0; back < 75; back++) {
  const d = new Date();
  d.setDate(d.getDate() - back);
  const wk = [0, 6].includes(d.getDay()) ? 12 : 0;
  const fast = 104 + g() * 9 + Math.sin(back / 6) * 5;
  const raw = [fast, fast + 42 + g() * 17 + wk * 0.6, fast + 34 + g() * 15 + wk * 0.4, fast + 40 + g() * 18 + wk];
  if (rnd() < 0.05) raw[1] += 45;
  if (rnd() < 0.04) raw[2] = 63 + g() * 3;
  if (rnd() < 0.03) raw[3] += 50;
  let take = [0, 1, 2, 3];
  const r = rnd();
  if (back === 0) take = take.filter((i) => new Date().getHours() >= opens[i]);
  else if (r < 0.1) take = [0, 1, 3];
  else if (r < 0.17) take = [0, 1, 2];
  else if (r < 0.22) take = [0, 1];
  for (const i of take) {
    const value = Math.round(Math.min(600, Math.max(40, raw[i])));
    await pool.query('INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1,$2,$3,$4)', [userId, todayStr(d), slots[i], value]);
    count++;
  }
}
console.log(`Seeded ${count} readings. Log in with ${EMAIL} / Demo@1234`);
await pool.end();
