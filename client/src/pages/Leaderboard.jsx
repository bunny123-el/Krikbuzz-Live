import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLiveMatch } from '../hooks/useLiveMatch.js';

export default function Leaderboard() {
  const [rows, setRows] = useState([]);
  const { user } = useAuth();
  const live = useLiveMatch({ recentBalls: [] });
  useEffect(() => { api.get('/api/matches/demo/leaderboard').then(({ data }) => setRows(data.leaderboard)); }, []);
  useEffect(() => { if (live.leaderboard.length) setRows(live.leaderboard); }, [live.leaderboard]);
  return <main className="sub-page"><div className="sub-heading"><div><span className="match-type">COMMUNITY</span><h1>Leaderboard</h1></div></div>
    {rows.length > 0 && <section className="podium card"><h2>Top predictors</h2><div className="podium-grid">{rows.slice(0,3).map((row, index) => <article className={`podium-place place-${index + 1}`} key={row.userId}><span>#{row.rank}</span><div className="avatar">{row.username?.slice(0,1).toUpperCase()}</div><b>{row.username}</b><strong>{row.totalPoints} pts</strong><small>{row.accuracy}% accuracy</small></article>)}</div></section>}
    <section className="card leaderboard"><div className="leader-head"><b>Rank</b><b>Fan</b><b>Points</b><b>Accuracy</b></div>
      {rows.length ? rows.map((r) => <div className={`leader-row ${user?.id === r.userId ? 'current' : ''}`} key={r.userId}><strong className="rank">{r.rank}</strong><span>{r.username}</span><b>{r.totalPoints}</b><span>{r.accuracy}%</span></div>) : <p className="empty-state">Leaderboard updates after settled predictions.</p>}
    </section>
  </main>;
}
