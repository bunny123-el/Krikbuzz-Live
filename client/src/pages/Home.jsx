import { Link } from 'react-router-dom';
import { Radio, ArrowRight, BarChart3, MessageCircle, Brain } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

export default function Home() {
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/api/matches/demo')
      .then(({ data }) => setMatch(data))
      .catch(() => setError('Live match data is temporarily unavailable'))
      .finally(() => setLoading(false));
  }, []);
  const label = match?.legalBalls >= 0 ? `${Math.floor(match.legalBalls / 6)}.${match.legalBalls % 6} overs` : 'Loading overs';
  return (
    <main>
      <section className="hero">
        <div className="hero-copy">
          <div className="live-label"><Radio size={13} /> LIVE NOW</div>
          <h1>Cricket, in<br /><span>every moment.</span></h1>
          <p>Follow every delivery, predict every over and join the conversation in real time.</p>
          <div className="hero-actions">
            <Link className="primary-button" to="/match/demo">Watch demo <ArrowRight size={18} /></Link>
            <Link className="secondary-button" to="/matches">Browse live matches</Link>
          </div>
        </div>
        <div className="hero-match card">
          <div className="match-meta"><span>DEMO T20 · LIVE</span><span>{loading ? 'Loading...' : label}</span></div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <div className="teams">
            <div className="team"><span className="flag">IN</span><strong>India</strong></div>
            <div className="score"><strong>{loading ? '—' : match?.totalRuns ?? 0}</strong><b>/{loading ? '—' : match?.wickets ?? 0}</b></div>
            <div className="versus">vs</div>
            <div className="team right"><strong>Australia</strong><span className="flag aus">AU</span></div>
          </div>
          <div className="overs">{loading ? 'Connecting to live score...' : `India ${label} · ${match?.target ? `Target ${match.target}` : 'Live innings'}`}</div>
        </div>
      </section>
      <section className="feature-strip">
        <article><BarChart3 /><div><b>Live analytics</b><span>Ball-by-ball insights</span></div></article>
        <article><MessageCircle /><div><b>Fan chat</b><span>Talk in real time</span></div></article>
        <article><Brain /><div><b>Match AI</b><span>Ask grounded questions</span></div></article>
      </section>
      <footer><span>Krikbuzz Live</span><span>Real-time cricket coverage</span></footer>
    </main>
  );
}
