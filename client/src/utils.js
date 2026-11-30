export const SLOTS = [
  { id: 'morning', label: 'Morning (fasting)' },
  { id: 'breakfast', label: 'After breakfast' },
  { id: 'lunch', label: 'After lunch' },
  { id: 'dinner', label: 'After dinner' },
];
export const slotLabel = (id) => SLOTS.find((s) => s.id === id)?.label ?? id;
export const slotOrder = (slot) => SLOTS.findIndex((s) => s.id === slot);

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => ymd(new Date());
export const addDays = (s, n) => {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() + n);
  return ymd(d);
};

export const fmtDate = (s) =>
  new Date(`${s}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const fmtRange = (from, to) => (from === to ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`);
export const longDate = (s) =>
  new Date(`${s}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

// Colour hint only (general 70–180 mg/dl band). Not medical advice.
export const status = (v) => (v < 70 ? 'low' : v > 180 ? 'high' : 'ok');
export const STATUS_NAME = { low: 'Low', ok: 'In range', high: 'High' };

export const average = (rows) => (rows.length ? Math.round(rows.reduce((a, r) => a + r.value, 0) / rows.length) : null);
export const inRange = (rows, from, to) => rows.filter((r) => r.date >= from && r.date <= to);

export function passwordScore(v) {
  if (!v) return 0;
  return (v.length >= 8) + /\d/.test(v) + /[A-Z]/.test(v) + (v.length >= 12 || /[^\w\s]/.test(v));
}
