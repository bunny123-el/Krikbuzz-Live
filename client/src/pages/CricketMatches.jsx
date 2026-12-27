import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';

function scoreLabel(score) {
  return (score || []).map((innings) => {
    if (innings.r === undefined) return '';
    const name = innings.inning ? `${innings.inning}: ` : '';
    const wickets = innings.w === undefined ? '' : `/${innings.w}`;
    const overs = innings.o === undefined ? '' : ` (${innings.o} overs)`;
    return `${name}${innings.r}${wickets}${overs}`;
  }).filter(Boolean).join(' · ');
}

export default function CricketMatches() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);

  const loadMatches = async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const { data } = await api.get('/api/cricket/matches');
      setMatches(data.matches);
      setError('');
      setUpdatedAt(new Date());
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to load live matches.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { loadMatches(); }, []);

  return (
    <main className="sub-page">
      <div className="sub-heading">
        <div><span className="match-type">CRICKET DATA</span><h1>Live matches</h1></div>
        <button className="secondary-button" type="button" onClick={() => loadMatches(true)} disabled={refreshing}>
          {refreshing ? 'Refreshing…' : 'Refresh matches'}
        </button>
      </div>
      {updatedAt && <p className="provider-updated">Updated {updatedAt.toLocaleTimeString()}</p>}
      {error && <div className="form-error" role="alert">{error}</div>}
      {loading ? <div className="loading-page"><div className="skeleton wide" /></div> :
        matches.length ? <section className="provider-match-list" aria-label="Matches from Cricket Data">
          {matches.map((match) => {
            const teams = (match.teamInfo || match.teams || []).map((team) =>
              typeof team === 'string' ? team : team?.name || team?.shortname || ''
            ).filter(Boolean);
            const state = match.status || (match.matchStarted ? 'Live' : 'Scheduled');
            return (
              <article className="card provider-match-card" key={match.id}>
                <div className="provider-match-meta"><span>{match.matchType || 'Cricket'}</span><span>{state}</span></div>
                <h2>{match.name || teams.join(' vs ')}</h2>
                {match.venue && <p>{match.venue}</p>}
                <strong className="provider-match-score">{scoreLabel(match.score) || 'Score not available yet'}</strong>
                <Link className="secondary-button" to={`/match/live/${encodeURIComponent(match.id)}`}>View match</Link>
              </article>
            );
          })}
        </section> : !error && <p className="empty-state">No matches were returned by the data provider.</p>}
      <p className="provider-attribution">Live match data provided by Cricket Data.</p>
    </main>
  );
}
