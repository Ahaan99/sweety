// Sample readings for the demo account. Pure (no database), so the rules it must respect can be unit tested.
import { SLOTS, todayStr } from '../src/rules.js';

// Long enough to always cover the current month and the whole previous month, so every report has data.
export const DEMO_DAYS = 75;

const SLOT_NAMES = Object.keys(SLOTS);
// Hour from which each slot is plausible, so "today" never shows a reading for a meal that has not happened yet.
const SLOT_FROM_HOUR = { morning: 6, breakfast: 9, lunch: 14, dinner: 20 };

// Small seeded generator (mulberry32). Seeded per calendar date, so a given day always gets the same values.
function mulberry32(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fasting around 104 mg/dl, a rise after each meal, slightly higher weekends,
// an occasional spike or low, and some forgotten readings.
function dayPlan(day, rnd) {
  const bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.73; // roughly normal, standard deviation 1
  const weekend = day.getDay() === 0 || day.getDay() === 6 ? 12 : 0;
  const fasting = 104 + bell() * 9;
  const values = {
    morning: fasting,
    breakfast: fasting + 42 + bell() * 17 + weekend * 0.6,
    lunch: fasting + 34 + bell() * 15 + weekend * 0.4,
    dinner: fasting + 40 + bell() * 18 + weekend,
  };
  if (rnd() < 0.05) values.breakfast += 45;
  if (rnd() < 0.04) values.lunch = 63 + bell() * 3;
  if (rnd() < 0.03) values.dinner += 50;

  const chance = rnd();
  let skipped = [];
  if (chance < 0.1) skipped = ['lunch'];
  else if (chance < 0.17) skipped = ['dinner'];
  else if (chance < 0.22) skipped = ['lunch', 'dinner'];
  return { values, skipped };
}

/** @returns {{ date: string, slot: string, value: number }[]} oldest first, ending on the day of `now` */
export function buildDemoReadings(now = new Date(), days = DEMO_DAYS) {
  const readings = [];
  for (let back = days - 1; back >= 0; back--) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    const date = todayStr(day);
    const { values, skipped } = dayPlan(day, mulberry32(Number(date.replaceAll('-', ''))));
    for (const slot of SLOT_NAMES) {
      if (skipped.includes(slot)) continue;
      if (back === 0 && now.getHours() < SLOT_FROM_HOUR[slot]) continue;
      readings.push({ date, slot, value: Math.round(Math.min(600, Math.max(40, values[slot]))) });
    }
  }
  return readings;
}
