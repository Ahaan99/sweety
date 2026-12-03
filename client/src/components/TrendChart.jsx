import { useLayoutEffect, useRef, useState } from 'react';
import { average, slotLabel, slotOrder, status } from '../utils.js';

const PAD = { l: 38, r: 32, t: 24, b: 28 };
const TIP_WIDTH = 200; // same as .ttip in styles.css
const LOW = 70;
const HIGH = 180;

const utc = (s, options) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
const dayName = (s) => utc(s, { weekday: 'short', day: 'numeric', month: 'short' });
const monthName = (s) => utc(s, { month: 'long', year: 'numeric' });
const px = (v) => Math.round(v * 10) / 10;

/** One entry per logged day, oldest first, with that day's readings in slot order. */
export function groupByDay(items) {
  const byDate = new Map();
  for (const r of items) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]);
  return [...byDate.keys()].sort().map((date) => {
    const rows = byDate.get(date).sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot));
    const values = rows.map((r) => r.value);
    return { date, day: Number(date.slice(8)), rows, low: Math.min(...values), high: Math.max(...values), avg: average(rows) };
  });
}

/** Vertical scale that always contains the 70–180 band and grows to fit unusual readings. */
export function valueScale(lowest, highest) {
  const lo = Math.max(0, Math.min(40, Math.floor((lowest - 15) / 10) * 10));
  const hi = Math.max(240, Math.ceil((highest + 15) / 20) * 20);
  const step = hi - lo > 420 ? 100 : 50;
  const ticks = [];
  for (let v = Math.ceil((lo + 1) / step) * step; v <= hi; v += step) ticks.push(v);
  return { lo, hi, ticks };
}

/**
 * The month of `to` (YYYY-MM-DD), one column per calendar day. Each logged day shows its
 * average, joined into a trend line, with a bar from that day's lowest to highest reading.
 */
export default function TrendChart({ items, to }) {
  const box = useRef(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState(null);
  const empty = !items.length;

  // Drawn at the real pixel width, so labels stay readable on a phone instead of shrinking.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const measure = () => { if (el.clientWidth) setWidth(el.clientWidth); };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [empty]);

  if (empty) {
    return (
      <div className="empt">
        <p><strong>No readings this month yet.</strong></p>
        <p className="muted">Your trend line appears after the first reading.</p>
      </div>
    );
  }

  const days = groupByDay(items);
  const latest = days[days.length - 1];
  const cur = days.find((d) => d.date === active);
  const selected = Number(to.slice(8));
  const [year, month] = to.split('-').map(Number);
  const total = new Date(year, month, 0).getDate();
  const overall = average(items);
  const inRangePct = Math.round((items.filter((r) => status(r.value) === 'ok').length / items.length) * 100);
  const hasGap = days.some((d, i) => i > 0 && d.day - days[i - 1].day > 1);

  const narrow = width < 480;
  const height = narrow ? 230 : 280;
  const bottom = height - PAD.b;
  const right = width - PAD.r;
  const dw = (right - PAD.l) / total;
  const { lo, hi, ticks } = valueScale(Math.min(...days.map((d) => d.low)), Math.max(...days.map((d) => d.high)));
  const x = (day) => PAD.l + (day - 0.5) * dw;
  const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * (bottom - PAD.t);
  const r = Math.min(4.5, Math.max(3, dw * 0.3));
  const every = dw >= 19 ? 1 : dw >= 10 ? 2 : 5;
  const labelled = (d) => every === 1 || (every === 2 ? d % 2 === 1 : d === 1 || d % 5 === 0);

  const nearest = (clientX, el) => {
    const at = clientX - el.getBoundingClientRect().left;
    const best = days.reduce((a, b) => (Math.abs(x(b.day) - at) < Math.abs(x(a.day) - at) ? b : a));
    return Math.abs(x(best.day) - at) <= Math.max(dw * 1.5, 28) ? best.date : null;
  };
  const onKeyDown = (e) => {
    const i = days.findIndex((d) => d.date === active);
    const last = days.length - 1;
    const next = {
      ArrowLeft: i < 0 ? last : Math.max(0, i - 1),
      ArrowRight: i < 0 ? last : Math.min(last, i + 1),
      Home: 0,
      End: last,
    }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      setActive(days[next].date);
    } else if (e.key === 'Escape') setActive(null);
  };

  // Beside the day on a wide screen; under the plot on a phone, where it would cover the chart.
  const tipLeft = cur && (x(cur.day) + 14 + TIP_WIDTH <= width ? x(cur.day) + 14 : Math.max(0, x(cur.day) - 14 - TIP_WIDTH));
  const tip = cur && (
    <div className={narrow ? 'ttip flat' : 'ttip'} style={narrow ? undefined : { left: px(tipLeft), top: PAD.t }}>
      <b>{dayName(cur.date)}</b>
      <ul>
        {cur.rows.map((row) => (
          <li key={row.id} className={status(row.value)}><i />{slotLabel(row.slot)}<b>{row.value}</b></li>
        ))}
      </ul>
      {cur.rows.length > 1 && <p>Day average<b>{cur.avg} mg/dl</b></p>}
    </div>
  );

  return (
    <div className="tc">
      <dl className="tsum">
        <div><dt>Average</dt><dd>{overall}<small>mg/dl</small></dd></div>
        <div><dt>In range</dt><dd>{inRangePct}<small>%</small></dd></div>
        <div><dt>Days logged</dt><dd>{days.length}<small>of {selected}</small></dd></div>
      </dl>

      <div
        ref={box}
        className="tplot"
        tabIndex={0}
        role="group"
        aria-label={`Daily glucose for ${monthName(to)}. ${days.length} of ${selected} days logged, average ${overall} mg/dl, ${inRangePct}% of readings in range. Use the left and right arrow keys to read each day.`}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onPointerMove={(e) => setActive(nearest(e.clientX, e.currentTarget))}
        onPointerDown={(e) => setActive(nearest(e.clientX, e.currentTarget))}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
      >
        <svg viewBox={`0 0 ${width} ${height}`} height={height} aria-hidden="true">
          <text x={PAD.l - 8} y="10" textAnchor="end">mg/dl</text>

          <rect className="tp-band" x={PAD.l} y={px(y(HIGH))} width={px(right - PAD.l)} height={px(y(LOW) - y(HIGH))} />
          {[HIGH, LOW].map((v) => (
            <g key={v}>
              <line className="tp-edge" x1={PAD.l} x2={right} y1={px(y(v))} y2={px(y(v))} />
              <text className="tp-bl" x={right + 8} y={px(y(v))} dy=".35em">{v}</text>
            </g>
          ))}
          {ticks.map((v) => (
            <g key={v}>
              <line className="tp-grid" x1={PAD.l} x2={right} y1={px(y(v))} y2={px(y(v))} />
              <text x={PAD.l - 8} y={px(y(v))} dy=".35em" textAnchor="end">{v}</text>
            </g>
          ))}

          <rect className="tp-sel" x={px(PAD.l + (selected - 1) * dw)} y={PAD.t} width={px(dw)} height={bottom - PAD.t} rx={Math.min(6, dw / 2)} />
          <line className="tp-axis" x1={PAD.l} x2={right} y1={bottom} y2={bottom} />
          {Array.from({ length: total }, (_, i) => i + 1).filter(labelled).map((d) => (
            <text key={d} className={d === selected ? 'tp-on' : d > selected ? 'tp-later' : undefined} x={px(x(d))} y={height - 8} textAnchor="middle">{d}</text>
          ))}

          {days.slice(1).map((d, i) => {
            const prev = days[i];
            const mid = px((x(prev.day) + x(d.day)) / 2);
            return (
              <path
                key={d.date}
                className={d.day - prev.day > 1 ? 'tp-ln tp-gap' : 'tp-ln'}
                d={`M${px(x(prev.day))} ${px(y(prev.avg))}C${mid} ${px(y(prev.avg))} ${mid} ${px(y(d.avg))} ${px(x(d.day))} ${px(y(d.avg))}`}
              />
            );
          })}

          {cur && <line className="tp-guide" x1={px(x(cur.day))} x2={px(x(cur.day))} y1={PAD.t} y2={bottom} />}

          {days.map((d, i) => (
            <g key={d.date} className="tp-day" style={{ '--n': i }}>
              {/* A spread too small to show outside the average marker is left out. */}
              {y(d.low) - y(d.high) > r * 2 + 6 && (
                <>
                  <line className="tp-wick" x1={px(x(d.day))} x2={px(x(d.day))} y1={px(y(d.high))} y2={px(y(d.low))} strokeWidth={r > 3 ? 2 : 1.5} />
                  <circle className={`tp-dot ${status(d.high)}`} cx={px(x(d.day))} cy={px(y(d.high))} r={px(r * 0.55)} />
                  <circle className={`tp-dot ${status(d.low)}`} cx={px(x(d.day))} cy={px(y(d.low))} r={px(r * 0.55)} />
                </>
              )}
              <circle className={`tp-avg ${status(d.avg)}`} cx={px(x(d.day))} cy={px(y(d.avg))} r={d === cur ? r + 2 : r} strokeWidth={r > 3 ? 2 : 1} />
            </g>
          ))}

          {/* A number on the chart helps while the month is nearly empty; later it only adds clutter. */}
          {days.length < 8 && (
            <text className="tp-val" x={px(x(latest.day))} y={px(y(latest.high) - r - 7)} textAnchor="middle">{latest.avg}</text>
          )}
        </svg>

        {!narrow && tip}
        <p className="vh" aria-live="polite">
          {cur ? `${dayName(cur.date)}: ${cur.rows.map((row) => `${slotLabel(row.slot)} ${row.value}`).join(', ')} mg/dl` : ''}
        </p>
      </div>
      {narrow && tip}

      <ul className="tkey">
        <li><i className="k-avg" />Daily average</li>
        <li><i className="k-wick" />Lowest to highest that day</li>
        <li><i className="k-band" />70–180 in range</li>
        {hasGap && <li><i className="k-gap" />Days without readings</li>}
      </ul>
    </div>
  );
}
