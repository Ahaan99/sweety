import { fmtDate, slotLabel, slotOrder, status } from '../utils.js';

const W = 760, H = 250, L = 38, R = 12, T = 14, B = 28;

// Smooth curve through points using horizontal-tangent Béziers (never overshoots).
function smooth(p) {
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 1; i < p.length; i++) {
    const [x0, y0] = p[i - 1];
    const [x1, y1] = p[i];
    const cx = ((x0 + x1) / 2).toFixed(1);
    d += ` C${cx} ${y0.toFixed(1)} ${cx} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return d;
}

/** Line chart of the month's readings up to `to` (YYYY-MM-DD). */
export default function TrendChart({ items, to }) {
  if (!items.length) {
    return (
      <div className="empt">
        <p><strong>No readings this month yet.</strong></p>
        <p className="muted">Your trend line appears after the first reading.</p>
      </div>
    );
  }
  const days = Number(to.slice(8));
  const maxV = Math.max(220, ...items.map((r) => r.value)) + 10;
  const minV = 40;
  const x = (r) => L + ((Number(r.date.slice(8)) - 1 + slotOrder(r.slot) / 4) / days) * (W - L - R);
  const y = (v) => T + (1 - (v - minV) / (maxV - minV)) * (H - T - B);
  const pts = [...items].sort((a, b) => a.date.localeCompare(b.date) || slotOrder(a.slot) - slotOrder(b.slot));
  const co = pts.map((r) => [x(r), y(r.value)]);
  const line = smooth(co);
  const area = `${line}L${co[co.length - 1][0].toFixed(1)} ${H - B}L${co[0][0].toFixed(1)} ${H - B}Z`;
  const ticks = [];
  for (let d = 1; d <= days; d += Math.max(1, Math.ceil(days / 10))) ticks.push(d);

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Line chart of glucose readings this month">
      <defs>
        <linearGradient id="lg" x1="0" x2="1"><stop offset="0" stopColor="#8b95ff" /><stop offset="1" stopColor="#f0c987" /></linearGradient>
        <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f0c987" stopOpacity=".3" /><stop offset="1" stopColor="#f0c987" stopOpacity="0" /></linearGradient>
      </defs>
      <rect x={L} y={y(180)} width={W - L - R} height={y(70) - y(180)} rx="10" style={{ fill: 'var(--ok)' }} opacity=".1" />
      <text x="4" y={y(180) + 4}>180</text>
      <text x="10" y={y(70) + 4}>70</text>
      {ticks.map((d) => <text key={d} x={L + ((d - 1) / days) * (W - L - R)} y={H - 8}>{d}</text>)}
      <path d={area} fill="url(#ag)" />
      <path d={line} fill="none" stroke="url(#lg)" strokeWidth="2.5" strokeLinecap="round" />
      {pts.map((r) => (
        <circle key={r.id} cx={x(r).toFixed(1)} cy={y(r.value).toFixed(1)} r="4.5" style={{ fill: `var(--${status(r.value)})`, stroke: 'var(--bg)' }} strokeWidth="1.5">
          <title>{`${fmtDate(r.date)} · ${slotLabel(r.slot)} · ${r.value} mg/dl`}</title>
        </circle>
      ))}
    </svg>
  );
}
