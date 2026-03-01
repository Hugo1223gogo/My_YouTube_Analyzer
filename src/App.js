import { useState } from 'react';
import Auth from './components/Auth';
import MainLayout from './components/MainLayout';
import './App.css';

function App() {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('chatapp_user');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed.username
        ? { ...parsed, firstName: parsed.firstName ?? '', lastName: parsed.lastName ?? '' }
        : { username: String(raw), firstName: '', lastName: '' };
    } catch {
      return { username: raw, firstName: '', lastName: '' };
    }
  });

  const handleLogin = (userObj) => {
    const normalized = {
      username: userObj.username,
      firstName: userObj.firstName ?? '',
      lastName: userObj.lastName ?? '',
    };
    localStorage.setItem('chatapp_user', JSON.stringify(normalized));
    setUser(normalized);
  };

  const handleLogout = () => {
    localStorage.removeItem('chatapp_user');
    setUser(null);
  };

  if (user) {
    return <MainLayout user={user} onLogout={handleLogout} />;
  }
  return <Auth onLogin={handleLogin} />;
}

export default App;
