const C = 2 * Math.PI * 54;

/** Donut chart. segments: [['ok'|'high'|'low', percent], ...] */
export default function Ring({ segments, animate }) {
  let offset = 0;
  return (
    <svg className="ring" viewBox="0 0 140 140" aria-hidden="true">
      <circle cx="70" cy="70" r="54" fill="none" style={{ stroke: 'var(--line)' }} strokeWidth="14" />
      {segments.map(([name, pct]) => {
        const len = (C * pct) / 100;
        const node = (
          <circle
            key={name}
            className={animate ? 'arc anim' : 'arc'}
            cx="70" cy="70" r="54" fill="none"
            style={{ stroke: `var(--${name})` }}
            strokeWidth="14"
            strokeDasharray={`${len.toFixed(1)} ${(C - len).toFixed(1)}`}
            strokeDashoffset={(-offset).toFixed(1)}
            transform="rotate(-90 70 70)"
          />
        );
        offset += len;
        return node;
      })}
    </svg>
  );
}
