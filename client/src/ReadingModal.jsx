import { useState } from 'react';
import { api } from './api.js';
import { SLOTS, todayStr } from './utils.js';

export default function ReadingModal({ initial, onClose, onSaved }) {
  const editing = Boolean(initial.id);
  const [form, setForm] = useState({ date: initial.date, slot: initial.slot || 'morning', value: initial.value ?? '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  // Quick checks for instant feedback. The server enforces every rule again.
  function check() {
    if (String(form.value).trim() === '') return 'Please enter a glucose value.';
    const typed = String(form.value).trim();
    const n = /^\d+$/.test(typed) ? Number(typed) : NaN; // digits only, the same rule the server applies
    if (!Number.isInteger(n) || n < 40 || n > 600) return 'Value must be between 40 and 600 mg/dl.';
    if (form.date > todayStr()) return 'Date cannot be in the future.';
    return '';
  }

  async function submit(e) {
    e.preventDefault();
    const problem = check();
    if (problem) return setError(problem);
    setError('');
    setBusy(true);
    try {
      await api(editing ? `/readings/${initial.id}` : '/readings', {
        method: editing ? 'PUT' : 'POST',
        body: { ...form, value: Number(form.value) },
      });
      onSaved(form.date, editing);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="glass modal" onSubmit={submit} noValidate role="dialog" aria-modal="true" aria-label={editing ? 'Edit reading' : 'Add reading'}>
        <h2>{editing ? 'Edit reading' : 'Add reading'}</h2>
        <label>Date<input type="date" max={todayStr()} value={form.date} onChange={set('date')} /></label>
        <label>Time slot
          <select value={form.slot} onChange={set('slot')}>
            {SLOTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label>Glucose (mg/dl)
          <input inputMode="numeric" value={form.value} onChange={set('value')} autoFocus placeholder="e.g. 112" />
        </label>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="row end">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn pri" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add reading'}</button>
        </div>
      </form>
    </div>
  );
}
