import { Fragment, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { passwordScore } from './utils.js';
import { DropMark } from './components/Brand.jsx';

const HEADLINE = 'A calmer way to follow your blood glucose.'.split(' ');
const STRENGTH = ['At least 8 characters.', 'Too weak', 'Fair', 'Good', 'Strong'];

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
    setMode(next);
    setError('');
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await api(`/auth/${reg ? 'register' : 'login'}`, { method: 'POST', body: form });
      setLeaving(true); // fade the screen out, then hand over to the dashboard
      await new Promise((r) => setTimeout(r, 420));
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
        <div className="glass trace" style={{ '--i': 7 }} aria-hidden="true">
          <div className="row sp">
            <span className="muted" style={{ fontSize: '.85rem' }}>After lunch</span>
            <span className="tag ok"><span className="pdot" />In range</span>
          </div>
          <p className="tn"><CountUp to={112} /><small>mg/dl</small></p>
          <svg viewBox="0 0 320 80" preserveAspectRatio="none">
            <defs>
              <linearGradient id="tg" x1="0" x2="1"><stop offset="0" stopColor="#7c8cff" /><stop offset="1" stopColor="#0e9f7e" /></linearGradient>
              <linearGradient id="tf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0e9f7e" stopOpacity=".28" /><stop offset="1" stopColor="#0e9f7e" stopOpacity="0" /></linearGradient>
            </defs>
            <path className="tf" d="M0 52C30 46 42 16 74 24S118 64 150 44S204 8 236 28S290 50 320 32V80H0Z" fill="url(#tf)" />
            <path className="tl" pathLength="1" d="M0 52C30 46 42 16 74 24S118 64 150 44S204 8 236 28S290 50 320 32" fill="none" stroke="url(#tg)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
        <ul className="facts rise" style={{ '--i': 9 }}>
          <li>Daily, month-to-date and last-month reports</li>
          <li>Time in range and trend at a glance</li>
          <li>Every account sees only its own readings</li>
        </ul>
      </section>

      <form ref={formRef} className="glass card rise" style={{ '--i': 3 }} id="authForm" data-m={reg ? 1 : 0} onSubmit={submit} onPointerMove={glow} noValidate>
        <div className="auth-overline"><span className="auth-pulse" /> YOUR PERSONAL GLUCOSE SPACE</div>
        <h2><span className="m0">Welcome back</span><span className="m1">Create your account</span></h2>
        <p className="muted fsub"><span className="m0">Log in to see today’s readings.</span><span className="m1">It takes less than a minute.</span></p>

        <div className="seg tabs" role="tablist">
          <button type="button" role="tab" aria-selected={!reg} onClick={() => switchMode('login')}>Log in</button>
          <button type="button" role="tab" aria-selected={reg} onClick={() => switchMode('register')}>Create account</button>
        </div>

        <div className="ex"><div inert={hidden}>
          <div className="fl">
            <input id="f-name" placeholder=" " autoComplete="name" value={form.name} onChange={set('name')} />
            <label htmlFor="f-name">Name</label>
          </div>
        </div></div>
        <div className="fl">
          <input id="f-email" type="email" placeholder=" " autoComplete="email" value={form.email} onChange={set('email')} />
          <label htmlFor="f-email">Email</label>
        </div>
        <div className="fl">
          <input id="f-pw" type={show ? 'text' : 'password'} placeholder=" " autoComplete={reg ? 'new-password' : 'current-password'} value={form.password} onChange={set('password')} />
          <label htmlFor="f-pw">Password</label>
          <button type="button" className="eye" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
        </div>
        <div className="ex"><div inert={hidden}>
          <div className="pwm" data-s={score}><i /><i /><i /><i /></div>
          <p className="muted" style={{ fontSize: '.8rem', marginTop: '.45rem' }}>{STRENGTH[score]}</p>
        </div></div>

        {error && <p className="err" role="alert">{error}</p>}
        <button className={`btn pri ${busy ? 'busy' : ''}`} disabled={busy}>
          <span className="m0">Log in</span><span className="m1">Create account</span>
        </button>
        <button type="button" className="lnk dm" onClick={() => setForm({ ...form, email: 'demo@sweety.app', password: 'Demo@1234' })}>Use the demo account</button>
        <p className="auth-footnote">A clearer picture of your day, one reading at a time.</p>
      </form>
    </main>
  );
}
