import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateReading, reportRanges, summarize, resolveToday, isRealDate, isSlot } from '../src/rules.js';

const today = '2026-10-15';
const ok = { date: '2026-10-15', slot: 'lunch', value: 120 };

test('accepts a valid reading', () => {
  assert.equal(validateReading(ok, [], today).ok, true);
  assert.equal(validateReading({ ...ok, value: '120' }, [], today).value, 120); // digits typed into the form
});

test('value is required', () => {
  for (const value of ['', '   ', null, undefined]) {
    assert.equal(validateReading({ ...ok, value }, [], today).message, 'Please enter a glucose value.');
  }
});

test('value must be a whole number between 40 and 600', () => {
  for (const value of [39, 601, 99.5, 'abc']) {
    assert.equal(validateReading({ ...ok, value }, [], today).message, 'Value must be between 40 and 600 mg/dl.');
  }
  assert.equal(validateReading({ ...ok, value: 40 }, [], today).ok, true);
  assert.equal(validateReading({ ...ok, value: 600 }, [], today).ok, true);
});

test('value must be a plain number, not something that merely converts to one', () => {
  for (const value of ['1e2', '0x64', '100.0', '+100', [100], true, { n: 100 }, Infinity]) {
    assert.equal(validateReading({ ...ok, value }, [], today).message, 'Value must be between 40 and 600 mg/dl.');
  }
});

test('one reading per slot per day', () => {
  const r = validateReading(ok, [{ slot: 'lunch' }], today);
  assert.equal(r.message, 'You already have an After lunch reading for this date.');
  const m = validateReading({ ...ok, slot: 'morning' }, [{ slot: 'morning' }], today);
  assert.equal(m.message, 'You already have a Morning (fasting) reading for this date.');
});

test('maximum 4 readings per day', () => {
  const others = ['morning', 'breakfast', 'lunch', 'dinner'].map((slot) => ({ slot }));
  assert.equal(validateReading(ok, others, today).message, 'You can add only 4 readings per day.');
});

test('date cannot be in the future', () => {
  const r = validateReading({ ...ok, date: '2026-10-16' }, [], today);
  assert.equal(r.message, 'Date cannot be in the future.');
});

test('date must be a real calendar day', () => {
  for (const date of ['2026-13-01', '2026-02-30', '2025-02-29', '2026-1-5', 'not-a-date', '', null, 20261015, ['2026-10-15']]) {
    assert.equal(isRealDate(date), false);
    assert.equal(validateReading({ ...ok, date }, [], today).message, 'Please choose a valid date.');
  }
  assert.equal(isRealDate('2024-02-29'), true);
});

test('slot must be one of the four known slots', () => {
  for (const slot of ['constructor', 'toString', '__proto__', 'LUNCH', '', null, ['lunch']]) {
    assert.equal(isSlot(slot), false);
    assert.equal(validateReading({ ...ok, slot }, [], today).message, 'Please choose a time slot.');
  }
});

test('report ranges match the brief (selected 15 Oct 2026)', () => {
  assert.deepEqual(reportRanges('2026-10-15'), {
    daily: { from: '2026-10-15', to: '2026-10-15' },
    monthToDate: { from: '2026-10-01', to: '2026-10-15' },
    monthly: { from: '2026-09-01', to: '2026-09-30' },
  });
});

test('previous month wraps across years and leap years', () => {
  assert.deepEqual(reportRanges('2026-01-10').monthly, { from: '2025-12-01', to: '2025-12-31' });
  assert.deepEqual(reportRanges('2024-03-05').monthly, { from: '2024-02-01', to: '2024-02-29' });
});

test('summary rounds the average to 1 decimal and handles empty', () => {
  assert.deepEqual(summarize([100, 101, 105]), { count: 3, highest: 105, lowest: 100, average: 102 });
  assert.equal(summarize([100, 101, 101]).average, 100.7);
  assert.deepEqual(summarize([]), { count: 0, highest: null, lowest: null, average: null });
});

test('client date is trusted only within one day of the server date', () => {
  const now = new Date(2026, 9, 15, 12); // 15 Oct 2026, server local time
  assert.equal(resolveToday('2026-10-16', now), '2026-10-16'); // user ahead of the server
  assert.equal(resolveToday('2026-10-14', now), '2026-10-14');
  assert.equal(resolveToday('2026-12-31', now), '2026-10-15'); // too far: ignored
  assert.equal(resolveToday('nonsense', now), '2026-10-15');
  assert.equal(resolveToday('2026-13-45', now), '2026-10-15');
  assert.equal(resolveToday(undefined, now), '2026-10-15');
});
