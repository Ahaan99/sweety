import { status } from '../utils.js';

const point = (t) => [110 - 90 * Math.cos(Math.PI * t), 110 - 90 * Math.sin(Math.PI * t)];
const arc = (a, b) => {
  const [p, q] = [point(a), point(b)];
  return `M${p[0].toFixed(1)} ${p[1].toFixed(1)}A90 90 0 0 1 ${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
};

/** Half-circle dial for one reading (scale 40–300 mg/dl). value = null shows an empty dial. */
export default function Gauge({ value = null }) {
  const t = value == null ? 0 : (Math.min(300, Math.max(40, value)) - 40) / 260;
  const knob = point(t);
  const p70 = point(30 / 260);
  const p180 = point(140 / 260);
  return (
    <div className={`gauge ${value == null ? 'ok' : status(value)}`}>
      <svg viewBox="0 -10 220 134" aria-hidden="true">
        <path d={arc(0, 1)} fill="none" style={{ stroke: 'var(--line)' }} strokeWidth="14" strokeLinecap="round" />
        {value != null && (
          <>
            <path d={arc(0, Math.max(t, 0.012))} fill="none" style={{ stroke: 'var(--c)' }} strokeWidth="14" strokeLinecap="round" />
            <circle cx={knob[0].toFixed(1)} cy={knob[1].toFixed(1)} r="11" style={{ fill: 'var(--bg)', stroke: 'var(--c)' }} strokeWidth="4" />
          </>
        )}
        <text x={(p70[0] - 14).toFixed(1)} y={(p70[1] - 8).toFixed(1)}>70</text>
        <text x={(p180[0] + 8).toFixed(1)} y={(p180[1] - 6).toFixed(1)}>180</text>
      </svg>
      <div className="gc"><b>{value ?? '–'}</b><span>mg/dl</span></div>
    </div>
  );
}
