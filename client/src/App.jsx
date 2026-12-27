import { Routes, Route, NavLink, Navigate } from 'react-router-dom';
import { Search, UserCircle } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { useEffect, useState } from 'react';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import LiveMatch from './pages/LiveMatch.jsx';
import Scorecard from './pages/Scorecard.jsx';
import Predictions from './pages/Predictions.jsx';
import Leaderboard from './pages/Leaderboard.jsx';
import ChatPage from './pages/ChatPage.jsx';
import AskAI from './pages/AskAI.jsx';
import Admin from './pages/Admin.jsx';
import CricketMatches from './pages/CricketMatches.jsx';
import ProviderMatch from './pages/ProviderMatch.jsx';

function Layout() {
  const { user, logout } = useAuth();
  const [theme, setTheme] = useState(() => localStorage.getItem('krikbuzz-theme') || 'dark');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('krikbuzz-theme', theme);
  }, [theme]);
  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink className="brand" to="/" aria-label="Krikbuzz Live home">
          <span className="brand-mark"><span /></span>
          <span><strong>Krikbuzz</strong><em>LIVE</em></span>
        </NavLink>
        <nav className="main-nav" aria-label="Main navigation">
          <NavLink to="/">Home</NavLink>
          <NavLink to="/match/demo">Live</NavLink>
          <NavLink to="/matches">Live matches</NavLink>
          <NavLink to="/scorecard/demo">Scorecard</NavLink>
          {user?.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
        </nav>
        <div className="nav-actions">
          <button className="icon-button" type="button" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀' : '◐'}</button>
          <NavLink className="icon-button" aria-label="Search match AI" to="/ask/demo"><Search size={18} /></NavLink>
          {user ? <button className="user-button" onClick={logout}><UserCircle size={18} /> {user.name} · Logout</button> :
            <NavLink className="login-button" to="/login">Sign in</NavLink>}
        </div>
      </header>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        <NavLink to="/"><span>Home</span></NavLink>
        <NavLink to="/match/demo"><span>Live</span></NavLink>
        <NavLink to="/predictions/demo"><span>Predict</span></NavLink>
        <NavLink to="/chat/demo"><span>Chat</span></NavLink>
      </nav>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/matches" element={<CricketMatches />} />
        <Route path="/match/live/:matchId" element={<ProviderMatch />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/match/demo" element={<LiveMatch />} />
        <Route path="/scorecard/demo" element={<Scorecard />} />
        <Route path="/predictions/demo" element={<Predictions />} />
        <Route path="/leaderboard/demo" element={<Leaderboard />} />
        <Route path="/chat/demo" element={<ChatPage />} />
        <Route path="/ask/demo" element={<AskAI />} />
        <Route path="/admin" element={user?.role === 'admin' ? <Admin /> : <Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export default function App() {
  return <AuthProvider><Layout /></AuthProvider>;
}
