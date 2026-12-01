import { todayStr } from './utils.js';

const BASE = (import.meta.env.VITE_API_URL || '') + '/api';

// The session is an httpOnly cookie set by the API. This code never sees or stores it.
export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'sweety-web', // required by the API on every change (CSRF protection)
        'X-Client-Date': todayStr(), // the browser's local "today" (see README notes)
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || 'Something went wrong. Please try again.');
    err.status = res.status;
    err.field = data?.field;
    throw err;
  }
  return data;
}
