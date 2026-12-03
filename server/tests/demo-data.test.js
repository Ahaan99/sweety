import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoReadings, DEMO_DAYS } from '../scripts/demo-data.js';
import { reportRanges, todayStr, validateReading } from '../src/rules.js';

const at = (y, m, d, hour = 23) => new Date(y, m - 1, d, hour);

test('every demo reading passes the rules a typed-in reading must pass', () => {
  const now = at(2026, 12, 3);
  const byDate = new Map();
  for (const reading of buildDemoReadings(now)) {
    const others = byDate.get(reading.date) || [];
    const result = validateReading(reading, others, todayStr(now));
    assert.equal(result.ok, true, `${reading.date} ${reading.slot} ${reading.value}: ${result.message}`);
    byDate.set(reading.date, [...others, reading]);
  }
  assert.equal(byDate.size, DEMO_DAYS);
});

test('demo data reaches from the start of the previous month to today', () => {
  for (const now of [at(2026, 12, 3), at(2026, 8, 31), at(2026, 3, 31), at(2027, 1, 1), at(2028, 3, 31)]) {
    const dates = buildDemoReadings(now).map((r) => r.date);
    const today = todayStr(now);
    assert.equal(dates.at(-1), today);
    assert.ok(dates[0] <= reportRanges(today).monthly.from, `${today}: starts ${dates[0]}`);
  }
});

test('a calendar day gets the same values whenever the data is generated', () => {
  const first = buildDemoReadings(at(2026, 12, 3));
  assert.deepEqual(buildDemoReadings(at(2026, 12, 3)), first);

  const later = buildDemoReadings(at(2026, 12, 8));
  const onDay = (list) => list.filter((r) => r.date === '2026-11-20');
  assert.ok(onDay(first).length >= 2);
  assert.deepEqual(onDay(later), onDay(first));
});

test('today only has readings for meals that have already happened', () => {
  const slotsToday = (hour) =>
    buildDemoReadings(at(2026, 12, 3, hour))
      .filter((r) => r.date === '2026-12-03')
      .map((r) => r.slot);
  assert.deepEqual(slotsToday(3), []);
  assert.deepEqual(slotsToday(7), ['morning']);
  assert.deepEqual(slotsToday(10), ['morning', 'breakfast']);
});
