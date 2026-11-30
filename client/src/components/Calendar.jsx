import { fmtDate, pad, status, todayStr } from '../utils.js';

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Month picker. A dot under a day means readings exist; its colour is that day's average. */
export default function Calendar({ readings, month, selected, onPick, onMonth }) {
  const today = todayStr();
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // Monday first
  const byDay = {};
  readings.filter((r) => r.date.startsWith(month)).forEach((r) => (byDay[r.date] ||= []).push(r.value));

  return (
    <div className="cal">
      <div className="ch">
        <button className="ib" onClick={() => onMonth(-1)} aria-label="Previous month">‹</button>
        <b>{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b>
        <button className="ib" onClick={() => onMonth(1)} disabled={month >= today.slice(0, 7)} aria-label="Next month">›</button>
      </div>
      <div className="cw">{DOW.map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="cg">
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const ds = `${month}-${pad(i + 1)}`;
          const vals = byDay[ds];
          const avg = vals && vals.reduce((a, b) => a + b, 0) / vals.length;
          return (
            <button
              key={ds}
              className={`cd ${ds === selected ? 'sel' : ''} ${ds === today ? 'tod' : ''}`}
              disabled={ds > today}
              onClick={() => onPick(ds)}
              aria-label={`${fmtDate(ds)}${vals ? `, ${vals.length} readings` : ''}`}
            >
              {i + 1}
              {vals && <i className={status(avg)} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
