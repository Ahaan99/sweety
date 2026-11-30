// Pure business rules: no database, no Express. Easy to unit test.

export const SLOTS = {
  morning: 'Morning (fasting)',
  breakfast: 'After breakfast',
  lunch: 'After lunch',
  dinner: 'After dinner',
};
export const MAX_PER_DAY = 4;

const pad = (n) => String(n).padStart(2, '0');
export const todayStr = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const isRealDate = (s) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s || '') &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

const fail = (field, message) => ({ ok: false, field, message });

/**
 * @param input   { date, slot, value }
 * @param others  the user's OTHER readings on the same date (exclude the one being edited)
 */
export function validateReading({ date, slot, value }, others = [], today = todayStr()) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return fail('value', 'Please enter a glucose value.');
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n < 40 || n > 600) {
    return fail('value', 'Value must be between 40 and 600 mg/dl.');
  }
  if (!isRealDate(date)) return fail('date', 'Please choose a valid date.');
  if (date > today) return fail('date', 'Date cannot be in the future.');
  if (!SLOTS[slot]) return fail('slot', 'Please choose a time slot.');
  if (others.length >= MAX_PER_DAY) return fail('date', 'You can add only 4 readings per day.');
  if (others.some((r) => r.slot === slot)) {
    const label = SLOTS[slot];
    const article = /^[aeiou]/i.test(label) ? 'an' : 'a';
    return fail('slot', `You already have ${article} ${label} reading for this date.`);
  }
  return { ok: true, value: n };
}

/** Date ranges for the three reports, relative to the selected date. */
export function reportRanges(date) {
  const [y, m] = date.split('-').map(Number);
  const ymd = (yy, mm, dd) => `${yy}-${pad(mm)}-${pad(dd)}`;
  const lastDay = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const pm = m === 1 ? 12 : m - 1;
  const py = m === 1 ? y - 1 : y;
  return {
    daily: { from: date, to: date },
    monthToDate: { from: ymd(y, m, 1), to: date },
    monthly: { from: ymd(py, pm, 1), to: ymd(py, pm, lastDay(py, pm)) },
  };
}

export function summarize(values) {
  if (!values.length) return { count: 0, highest: null, lowest: null, average: null };
  const sum = values.reduce((a, b) => a + b, 0);
  return {
    count: values.length,
    highest: Math.max(...values),
    lowest: Math.min(...values),
    average: Math.round((sum / values.length) * 10) / 10,
  };
}

/**
 * "Today" for the future-date rule. The browser sends its own local date in the
 * X-Client-Date header so a user east/west of the server is not told that today
 * is "in the future". Only trusted if within one day of the server's date.
 */
export function resolveToday(header, now = new Date()) {
  const server = todayStr(now);
  if (!isRealDate(header)) return server;
  const diff = Math.abs(Date.parse(`${header}T00:00:00Z`) - Date.parse(`${server}T00:00:00Z`)) / 86400000;
  return diff <= 1 ? header : server;
}
