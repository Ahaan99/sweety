import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import ReadingModal from './ReadingModal.jsx';
import Gauge from './components/Gauge.jsx';
import Meter from './components/Meter.jsx';
import Ring from './components/Ring.jsx';
import TrendChart from './components/TrendChart.jsx';
import Calendar from './components/Calendar.jsx';
import { DropMark } from './components/Brand.jsx';
import {
  SLOTS, STATUS_NAME, addDays, average, fmtDate, fmtRange, greeting, inRange, longDate,
  pad, slotLabel, slotOrder, status, todayStr,
} from './utils.js';

const TABS = [['daily', 'Daily'], ['monthToDate', 'Month to date'], ['monthly', 'Last month']];

// One fetch covers the calendar month, the last 30 days and this month's chart.
function readingRange(date, month) {
  const today = todayStr();
  const [y, m] = month.split('-').map(Number);
  const monthEnd = `${month}-${pad(new Date(y, m, 0).getDate())}`;
  const from = [`${month}-01`, addDays(date, -29), `${date.slice(0, 7)}-01`].sort()[0];
  const to = [date, monthEnd < today ? monthEnd : today].sort().pop();
  return [from, to];
}

function Stat({ label, value, unit = 'mg/dl' }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <p>{value}{unit && <small>{unit}</small>}</p>
    </div>
  );
}

export default function Dashboard({ user, onLogout }) {
  const [date, setDate] = useState(todayStr());
  const [month, setMonth] = useState(todayStr().slice(0, 7));
  const [tab, setTab] = useState('daily');
  const [report, setReport] = useState(null);
  const [all, setAll] = useState([]);
  const [modal, setModal] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState({ text: '', on: false });
  const first = useRef(true); // entrance animations play once, not on every refresh
  const toastTimer = useRef();

  const load = useCallback(async () => {
    try {
      setError('');
      const [from, to] = readingRange(date, month);
      const [rep, list] = await Promise.all([
        api(`/reports?date=${date}`),
        api(`/readings?from=${from}&to=${to}&limit=500`),
      ]);
      setReport(rep);
      setAll(list.items);
    } catch (err) {
      if (err.status === 401) return onLogout();
      setError(err.message);
    }
  }, [date, month, onLogout]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { first.current = false; }, []);

  const say = (text) => {
    setToast({ text, on: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast((t) => ({ ...t, on: false })), 2200);
  };

  const pick = (d) => { setDate(d); setMonth(d.slice(0, 7)); };
  const moveMonth = (delta) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  };

  async function remove() {
    try {
      await api(`/readings/${confirm.id}`, { method: 'DELETE' });
      setConfirm(null);
      say('Reading deleted');
      load();
    } catch (err) {
      setConfirm(null);
      setError(err.message);
    }
  }

  const rz = first.current ? 'rise' : '';
  const day = (report?.daily.items || []).slice().sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot));
  const bySlot = Object.fromEntries(day.map((r) => [r.slot, r]));
  const latest = day[day.length - 1];
  const current = report?.[tab];

  // last 30 days: time in range + averages
  const last30 = inRange(all, addDays(date, -29), date);
  const counts = { low: 0, ok: 0, high: 0 };
  last30.forEach((r) => counts[status(r.value)]++);
  const pct = (k) => (last30.length ? (counts[k] / last30.length) * 100 : 0);
  const fasting = average(last30.filter((r) => r.slot === 'morning'));
  const afterMeal = average(last30.filter((r) => r.slot !== 'morning'));
  const monthStart = `${date.slice(0, 7)}-01`;

  const avgCell = (title, value, sub) => (
    <div className="kc">
      <h3>{title}</h3>
      <p className="kn">{value ?? '–'}{value != null && <small>mg/dl</small>}</p>
      {value != null && <Meter value={value} />}
      <p className="muted" style={{ fontSize: '.82rem' }}>{sub}</p>
    </div>
  );

  return (
    <div className="wrap">
      <header className={`glass bar ${rz}`} style={{ '--i': 0 }}>
        <span className="brand"><DropMark />Sweety</span>
        <div className="row">
          <div className="user"><span className="av">{user.name[0].toUpperCase()}</span><span className="un">{user.name}</span></div>
          <button className="btn sm" onClick={onLogout}>Log out</button>
        </div>
      </header>

      <div className={`hd ${rz}`} style={{ '--i': 1 }}>
        <div>
          <h1>{greeting()}, {user.name.split(' ')[0]}</h1>
          <p className="muted" style={{ marginTop: '.4rem' }}>{longDate(date)}</p>
        </div>
        <button className="btn pri" onClick={() => setModal({ date })}>Add reading</button>
      </div>

      {error && <p className="err" role="alert">{error}</p>}

      <section className={`glass kpi ${rz}`} style={{ '--i': 2 }} aria-label="Overview">
        <div className="kc">
          <h3>Latest reading</h3>
          <Gauge value={latest ? latest.value : null} />
          {latest ? (
            <div className="row">
              <span className={`tag ${status(latest.value)}`}>{STATUS_NAME[status(latest.value)]}</span>
              <span className="muted" style={{ fontSize: '.88rem' }}>{slotLabel(latest.slot)}</span>
            </div>
          ) : <p className="muted" style={{ fontSize: '.9rem' }}>No readings for this day yet.</p>}
        </div>
        <div className="kc">
          <h3>Time in range</h3>
          <div className="ringw">
            <Ring animate={first.current} segments={[['ok', pct('ok')], ['high', pct('high')], ['low', pct('low')]]} />
            <div className="rc"><b>{last30.length ? `${Math.round(pct('ok'))}%` : '–'}</b><span>last 30 days</span></div>
          </div>
          <ul className="lg">
            <li className="ok"><i />In range<b>{Math.round(pct('ok'))}%</b></li>
            <li className="high"><i />High<b>{Math.round(pct('high'))}%</b></li>
            <li className="low"><i />Low<b>{Math.round(pct('low'))}%</b></li>
          </ul>
        </div>
        {avgCell('Fasting average', fasting, 'Morning readings, last 30 days')}
        {avgCell('After-meal average', afterMeal, 'Breakfast, lunch and dinner, last 30 days')}
      </section>

      <div className={`cols ${rz}`} style={{ '--i': 3 }}>
        <section className="glass panel" aria-labelledby="g1">
          <div className="ph"><h2 id="g1">Readings for {fmtDate(date)}</h2><span>{day.length} of 4 logged</span></div>
          <div>
            {SLOTS.map((s) => {
              const r = bySlot[s.id];
              return r ? (
                <div key={s.id} className={`rl ${status(r.value)}`}>
                  <div className="sn">{s.label}<span className="tag">{STATUS_NAME[status(r.value)]}</span></div>
                  <p className="big">{r.value}<small>mg/dl</small></p>
                  <Meter value={r.value} />
                  <div className="acts">
                    <button className="lnk" onClick={() => setModal(r)}>Edit</button>
                    <button className="lnk d" onClick={() => setConfirm(r)}>Delete</button>
                  </div>
                </div>
              ) : (
                <div key={s.id} className="rl empty">
                  <div className="sn">{s.label}</div>
                  <p className="nl">Not logged yet</p>
                  <div className="acts"><button className="btn sm" onClick={() => setModal({ date, slot: s.id })}>Add reading</button></div>
                </div>
              );
            })}
          </div>
          <p className="legend">
            <span className="ok"><i />70–180 in range</span><span className="high"><i />Above 180</span><span className="low"><i />Below 70</span>
          </p>
        </section>
        <section className="glass panel" aria-label="Calendar">
          <Calendar readings={all} month={month} selected={date} onPick={pick} onMonth={moveMonth} />
        </section>
      </div>

      <div className={`cols ${rz}`} style={{ '--i': 4 }}>
        <section className="glass panel">
          <div className="ph"><h2>This month so far</h2><span>{fmtRange(monthStart, date)}</span></div>
          <TrendChart items={inRange(all, monthStart, date)} to={date} />
        </section>
        <section className="glass panel" aria-labelledby="g2">
          <h2 id="g2" style={{ fontSize: '1.65rem' }}>Reports</h2>
          <div className="seg" role="tablist">
            {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          {!current ? <p className="muted">Loading…</p> : (
            <>
              <p className="range">{fmtRange(current.from, current.to)}</p>
              {current.count === 0 ? (
                <div className="empt">
                  <p><strong>No readings in this period yet.</strong></p>
                  <p className="muted">Add a reading and your highest, lowest and average will show up here.</p>
                </div>
              ) : (
                <div className="stats">
                  <Stat label="Highest" value={current.highest} />
                  <Stat label="Lowest" value={current.lowest} />
                  <Stat label="Average" value={current.average.toFixed(1)} />
                  <Stat label="Readings" value={current.count} unit="" />
                </div>
              )}
              {tab === 'daily' && current.count > 0 && (
                <ul className="list">
                  {current.items.map((r) => (
                    <li key={r.id} className={status(r.value)}><span>{slotLabel(r.slot)}</span><b>{r.value} mg/dl</b></li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
      <footer className={`foot ${rz}`} style={{ '--i': 5 }}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
          <circle cx="8" cy="8" r="6.6" /><path d="M8 7.4v3.6" /><circle cx="8" cy="5" r=".5" fill="currentColor" />
        </svg>
        <p><strong>For personal tracking only.</strong> The 70–180 mg/dl range is a general reference, not a personal target or medical advice. Follow the targets and guidance from your doctor.</p>
      </footer>

      {modal && (
        <ReadingModal
          initial={modal}
          onClose={() => setModal(null)}
          onSaved={(d, edited) => { setModal(null); say(edited ? 'Reading updated' : 'Reading added'); d === date ? load() : pick(d); }}
        />
      )}
      {confirm && (
        <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && setConfirm(null)}>
          <div className="glass modal" role="alertdialog" aria-modal="true" aria-label="Delete reading">
            <h2>Delete this reading?</h2>
            <p className="muted">{slotLabel(confirm.slot)} · {confirm.value} mg/dl on {fmtDate(confirm.date)}. This cannot be undone.</p>
            <div className="row end">
              <button className="btn" onClick={() => setConfirm(null)}>Keep it</button>
              <button className="btn danger" onClick={remove}>Delete reading</button>
            </div>
          </div>
        </div>
      )}
      <div id="toast" className={toast.on ? 'on' : ''} role="status" aria-live="polite">{toast.text}</div>
    </div>
  );
}
