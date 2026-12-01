import { Fragment, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { passwordScore } from './utils.js';
import { DropMark } from './components/Brand.jsx';

const HEADLINE = 'A calmer way to follow your blood glucose.'.split(' ');
const STRENGTH = ['At least 8 characters.', 'Too weak', 'Fair', 'Good', 'Strong'];
const TRACE = 'M0 52C30 46 42 16 74 24S118 64 150 44S204 8 236 28S276 46 292 34';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function CountUp({ to }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setN(to);
    const t0 = performance.now() + 900;
    let raf;
    const tick = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 1500));
      setN(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <b>{n}</b>;
}

export default function Auth({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [show, setShow] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [shakes, setShakes] = useState(0);
  const formRef = useRef(null);
  const reg = mode === 'register';
  const score = reg ? passwordScore(form.password) : 0;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const hidden = reg ? undefined : ''; // `inert` keeps the collapsed fields out of the tab order

  // restart the shake animation every time a submit fails
  useEffect(() => {
    const el = formRef.current;
    if (!shakes || !el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }, [shakes]);

  const glow = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
  };

  function switchMode(next) {
    if (next === mode) return;
    setMode(next);
    setError('');
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await api(`/auth/${reg ? 'register' : 'login'}`, { method: 'POST', body: form });
      setDone(true); // the button confirms, then the screen fades out and hands over to the dashboard
      await wait(380);
      setLeaving(true);
      await wait(420);
      onAuth(data);
    } catch (err) {
      setError(err.message);
      setShakes((n) => n + 1);
      setBusy(false);
    }
  }

  return (
    <main className={`auth ${leaving ? 'leave' : ''}`}>
      <section className="hero">
        <div className="brand rise" style={{ '--i': 0 }}><DropMark />Sweety</div>
        <h1 className="logo">
          {HEADLINE.map((w, i) => (
            <Fragment key={i}>
              <span className="w"><span style={{ animationDelay: `${150 + i * 80}ms` }}>{w}</span></span>{' '}
            </Fragment>
          ))}
        </h1>
        <p className="sub rise" style={{ '--i': 6 }}>Log up to four readings a day and see how they add up.</p>
        <div className="hero-data">
          <div className="glass trace" style={{ '--i': 8 }} aria-hidden="true">
            <div className="row sp">
              <span className="muted tcap">After lunch</span>
              <span className="tag ok"><span className="pdot" />In range</span>
            </div>
            <p className="tn"><CountUp to={112} /><small>mg/dl</small></p>
            <div className="spark">
              <svg viewBox="0 0 320 80">
                <defs>
                  <linearGradient id="tg" x1="0" x2="1"><stop offset="0" stopColor="#7c8cff" /><stop offset="1" stopColor="#0e9f7e" /></linearGradient>
                  <linearGradient id="tf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0e9f7e" stopOpacity=".28" /><stop offset="1" stopColor="#0e9f7e" stopOpacity="0" /></linearGradient>
                  <linearGradient id="tm" x1="0" x2="1"><stop offset=".7" stopColor="#fff" /><stop offset=".91" stopColor="#fff" stopOpacity="0" /></linearGradient>
                  <mask id="tk"><rect width="320" height="80" fill="url(#tm)" /></mask>
                </defs>
                <path className="tf" d={`${TRACE}V80H0Z`} fill="url(#tf)" mask="url(#tk)" />
                <path className="tl" pathLength="1" d={TRACE} fill="none" stroke="url(#tg)" strokeWidth="3" strokeLinecap="round" />
              </svg>
              <i className="now" />
            </div>
          </div>
          <ul className="facts">
            <li>Daily, month-to-date and last-month reports</li>
            <li>Time in range and trend at a glance</li>
            <li>Every account sees only its own readings</li>
          </ul>
        </div>
      </section>

      <form ref={formRef} className="glass card" id="authForm" data-m={reg ? 1 : 0} onSubmit={submit} onPointerMove={glow} noValidate>
        <div className="auth-overline"><span className="auth-pulse" /> YOUR PERSONAL GLUCOSE SPACE</div>
        <h2 className="swap">
          <span className="m0" aria-hidden={reg}>Welcome back</span>
          <span className="m1" aria-hidden={!reg}>Create your account</span>
        </h2>
        <p className="muted fsub swap">
          <span className="m0" aria-hidden={reg}>Log in to see today’s readings.</span>
          <span className="m1" aria-hidden={!reg}>It takes less than a minute.</span>
        </p>

        <div className="seg tabs" role="tablist">
          <button type="button" role="tab" aria-selected={!reg} onClick={() => switchMode('login')}>Log in</button>
          <button type="button" role="tab" aria-selected={reg} onClick={() => switchMode('register')}>Create account</button>
        </div>

        <div className="ex"><div inert={hidden}>
          <div className="fl">
            <input id="f-name" name="name" placeholder=" " autoComplete="name" value={form.name} onChange={set('name')} />
            <label htmlFor="f-name">Name</label>
          </div>
        </div></div>
        <div className="fl">
          <input id="f-email" name="email" type="email" placeholder=" " autoComplete="email" value={form.email} onChange={set('email')} />
          <label htmlFor="f-email">Email</label>
        </div>
        <div className="fl">
          <input id="f-pw" name="password" type={show ? 'text' : 'password'} placeholder=" " autoComplete={reg ? 'new-password' : 'current-password'} value={form.password} onChange={set('password')} />
          <label htmlFor="f-pw">Password</label>
          <button type="button" className="eye" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
        </div>
        <div className="ex"><div inert={hidden}>
          <div className="pwm" data-s={score}><i /><i /><i /><i /></div>
          <p className="muted hint">{STRENGTH[score]}</p>
        </div></div>

        {error && <p className="err" role="alert">{error}</p>}
        <button className={`btn pri${busy ? ' busy' : ''}${done ? ' done' : ''}`} disabled={busy} aria-busy={busy}>
          <span className="swap lbl">
            <span className="m0" aria-hidden={reg}>Log in</span>
            <span className="m1" aria-hidden={!reg}>Create account</span>
          </span>
          <span className="spin" aria-hidden="true" />
          <svg className="tick" viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </button>
        <p className="auth-footnote">A clearer picture of your day, one reading at a time.</p>
      </form>
    </main>
  );
}
