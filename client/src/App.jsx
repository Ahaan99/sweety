import { useState } from 'react';
import Auth from './Auth.jsx';
import Dashboard from './Dashboard.jsx';

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('sweety_user') || 'null'));

  const login = ({ token, user }) => {
    localStorage.setItem('sweety_token', token);
    localStorage.setItem('sweety_user', JSON.stringify(user));
    setUser(user);
  };
  const logout = () => {
    localStorage.removeItem('sweety_token');
    localStorage.removeItem('sweety_user');
    setUser(null);
  };

  return user ? <Dashboard user={user} onLogout={logout} /> : <Auth onAuth={login} />;
}
