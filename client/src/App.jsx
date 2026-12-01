import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Auth from './Auth.jsx';
import Dashboard from './Dashboard.jsx';

// Earlier versions kept the login token here, readable by any script on the page.
const LEGACY_KEYS = ['sweety_token', 'sweety_user'];

export default function App() {
  const [user, setUser] = useState(undefined); // undefined: still asking the server who is signed in

  useEffect(() => {
    LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
    let live = true;
    api('/auth/me')
      .then((data) => live && setUser(data.user))
      .catch(() => live && setUser(null));
    return () => { live = false; };
  }, []);

  const login = useCallback(({ user: signedIn }) => setUser(signedIn), []);
  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' }); // revokes the session on the server
    } catch {
      // The cookie may already be gone or the server unreachable; leave the dashboard either way.
    }
    setUser(null);
  }, []);

  if (user === undefined) {
    return <main className="auth" aria-busy="true"><p className="muted" role="status">Loading…</p></main>;
  }
  return user ? <Dashboard user={user} onLogout={logout} /> : <Auth onAuth={login} />;
}
