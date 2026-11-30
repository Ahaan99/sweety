import { status } from '../utils.js';

/** Thin bar showing where a value sits on the 40–300 scale, with the 70–180 band shaded. */
export default function Meter({ value }) {
  const left = ((Math.min(300, Math.max(40, value)) - 40) / 260) * 100;
  return (
    <div className={`meter ${status(value)}`}>
      <i className="band" />
      <b style={{ left: `${left.toFixed(1)}%` }} />
    </div>
  );
}
