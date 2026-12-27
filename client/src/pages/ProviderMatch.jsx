import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../services/api.js';

const configuredRefreshMs = Number(import.meta.env.VITE_CRICKET_REFRESH_MS);
const REFRESH_INTERVAL_MS = Number.isFinite(configuredRefreshMs) && configuredRefreshMs >= 5000
  ? configuredRefreshMs
  : 15000;

function firstRecord(value) {
  if (Array.isArray(value)) return value[0] || null;
  return value && typeof value === 'object' ? value : null;
}

function records(value, key) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.[key])) return value[key];
  if (Array.isArray(value?.data)) return value.data;
  return [];
}

function playerName(player) {
  return player?.name || player?.batsman?.name || player?.bowler?.name || '—';
}

function formatBall(ball) {
  const commentary = ball?.commentary || ball?.text || ball?.event || ball?.result;
  if (typeof commentary === 'string' && commentary.trim()) return commentary;
  return [
    ball?.over !== undefined && ball?.ball !== undefined ? `${ball.over}.${ball.ball}` : null,
    ball?.batsman,
    ball?.runs !== undefined ? `${ball.runs} runs` : null,
    ball?.wicket ? 'Wicket' : null
  ].filter(Boolean).join(' · ');
}

function isCompletedMatch(match) {
  if (match?.matchEnded === true || match?.matchEnded === 1 || match?.matchEnded === 'true') return true;
  return /\b(won by|draw|tied|abandoned|no result|completed|match ended)\b/i.test(match?.status || '');
}

function highlightText(item) {
  if (typeof item === 'string') return item;
  return item?.text || item?.description || '';
}

export default function ProviderMatch() {
  const { matchId } = useParams();
  const [match, setMatch] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [partialErrors, setPartialErrors] = useState([]);
  const [commentaryUnavailable, setCommentaryUnavailable] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);

  useEffect(() => {
    let active = true;
    let pending = false;
    let timer;
    const load = async () => {
      if (pending) return;
      pending = true;
      const [matchResult] = await Promise.allSettled([
        api.get(`/api/cricket/matches/${encodeURIComponent(matchId)}`)
      ]);
      if (!active) return;
      let matchData = null;
      if (matchResult.status === 'fulfilled') {
        matchData = firstRecord(matchResult.value.data.match);
        setMatch(matchData);
        setError('');
      } else {
        setError(matchResult.reason.response?.data?.error || 'Unable to load this live match.');
      }

      const completed = isCompletedMatch(matchData);
      const bbbDisabled = matchData?.bbbEnabled === false ||
        matchData?.bbbEnabled === 0 ||
        matchData?.bbbEnabled === 'false';
      const skipBallRequest = completed || bbbDisabled;
      const [scorecardResult, ballsResult] = await Promise.allSettled([
        api.get(`/api/cricket/matches/${encodeURIComponent(matchId)}/scorecard`),
        skipBallRequest
          ? Promise.resolve({ data: { balls: [], available: false } })
          : api.get(`/api/cricket/matches/${encodeURIComponent(matchId)}/balls`)
      ]);
      if (!active) return;
      const errors = [];
      if (scorecardResult.status === 'fulfilled') setScorecard(scorecardResult.value.data.scorecard);
      else errors.push(`Scorecard: ${scorecardResult.reason.response?.data?.error || 'not available'}`);
      if (ballsResult.status === 'fulfilled') {
        setBalls(records(ballsResult.value.data.balls, 'balls'));
        setCommentaryUnavailable(skipBallRequest || ballsResult.value.data.available === false);
      } else if (ballsResult.reason.response?.data?.code === 'BALL_BY_BALL_UNAVAILABLE') {
        setBalls([]);
        setCommentaryUnavailable(true);
      } else {
        setCommentaryUnavailable(false);
        errors.push(`Ball-by-ball: ${ballsResult.reason.response?.data?.error || 'not available'}`);
      }
      setPartialErrors(errors);
      setUpdatedAt(new Date());
      setLoading(false);
      pending = false;
      if (completed) clearInterval(timer);
    };
    timer = setInterval(load, REFRESH_INTERVAL_MS);
    load();
    return () => { active = false; clearInterval(timer); };
  }, [matchId]);

  const scorecardInnings = Array.isArray(scorecard)
    ? scorecard
    : records(scorecard?.scorecard, 'innings');
  const providerBalls = balls.flatMap((item) => Array.isArray(item?.balls) ? item.balls : [item]);
  const teams = match?.teamInfo?.length
    ? match.teamInfo
    : (match?.teams || []).map((team) => typeof team === 'string' ? { name: team } : team);
  const teamNames = teams.map((team) => team.name || team.shortname).filter(Boolean);
  const completed = isCompletedMatch(match);
  const highlights = (Array.isArray(match?.highlights) ? match.highlights : [])
    .map(highlightText).filter(Boolean);

  if (loading && !match) return <main className="loading-page"><div className="skeleton wide" /></main>;
  return (
    <main className="sub-page provider-match-page">
      <div className="sub-heading">
        <div><span className="match-type">LIVE MATCH</span><h1>{match?.name || teamNames.join(' vs ') || 'Match details'}</h1></div>
        <Link className="secondary-button" to="/matches">All matches</Link>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {updatedAt && <p className="provider-updated">Provider data updated {updatedAt.toLocaleTimeString()}</p>}
      {match && <>
        <section className="card provider-score-card">
          <div className="provider-match-meta"><span>{match.matchType || 'Cricket'}</span><span>{match.status || (match.matchStarted ? 'Live' : 'Scheduled')}</span></div>
          <div className="provider-team-list">
            {teams.map((team, index) => {
              const image = typeof team.img === 'string' && /^https:\/\//i.test(team.img) ? team.img : '';
              const name = team.name || team.shortname || '';
              return <strong className="provider-team" key={team.id || name || index}>
                <span className="flag">{image ? <img src={image} alt="" referrerPolicy="no-referrer" /> : name.slice(0, 2)}</span>
                {name}
              </strong>;
            })}
          </div>
          {(match.score || []).map((innings, index) => <p className="provider-score-line" key={innings.inning || index}>
            <strong>{innings.inning || `Innings ${index + 1}`}</strong>
            <span>{innings.r ?? '—'}{innings.w === undefined ? '' : `/${innings.w}`}{innings.o === undefined ? '' : ` (${innings.o} overs)`}</span>
          </p>)}
          {match.venue && <p>{match.venue}</p>}
        </section>
        {completed && <section className="card provider-result-card">
          <h2>Final result</h2>
          <p>{typeof match.result === 'string' ? match.result : match.status || 'Match completed'}</p>
          {highlights.length > 0 && <><h3>Match highlights</h3><ul>{highlights.map((item, index) => <li key={index}>{item}</li>)}</ul></>}
        </section>}
        {partialErrors.map((message) => <div className="form-error" role="alert" key={message}>{message}</div>)}
        <div className="provider-detail-grid">
          <section className="card provider-detail-card">
            <div className="card-title"><h2>Scorecard</h2></div>
            {scorecardInnings.length ? scorecardInnings.map((innings, index) => (
              <div className="provider-innings" key={innings.inning || index}>
                <h3>{innings.inning || `Innings ${index + 1}`}</h3>
                <h4>Batting</h4>
                <div className="provider-table provider-table-head"><b>Player</b><b>R</b><b>B</b><b>4s</b><b>6s</b><b>SR</b></div>
                {records(innings.batting, 'batters').map((player, playerIndex) => <div className="provider-table" key={player.id || playerName(player) || playerIndex}>
                  <span>{playerName(player)}</span><span>{player.r ?? player.runs ?? '—'}</span><span>{player.b ?? player.balls ?? '—'}</span>
                  <span>{player['4s'] ?? player.fours ?? '—'}</span><span>{player['6s'] ?? player.sixes ?? '—'}</span><span>{player.sr ?? player.strikeRate ?? '—'}</span>
                </div>)}
                <h4>Bowling</h4>
                <div className="provider-table provider-bowling-table provider-table-head"><b>Bowler</b><b>O</b><b>R</b><b>W</b><b>Eco</b></div>
                {records(innings.bowling, 'bowlers').map((player, playerIndex) => <div className="provider-table provider-bowling-table" key={player.id || playerName(player) || playerIndex}>
                  <span>{playerName(player)}</span><span>{player.o ?? player.overs ?? '—'}</span><span>{player.r ?? player.runs ?? '—'}</span>
                  <span>{player.w ?? player.wickets ?? '—'}</span><span>{player.eco ?? player.economy ?? '—'}</span>
                </div>)}
                {innings.extras && <p>Extras: {innings.extras.r ?? innings.extras.total ?? '—'}</p>}
                {Array.isArray(innings.fow) && <p>Fall of wickets: {innings.fow.map((wicket) => wicket.score || wicket.runs).filter(Boolean).join(', ') || '—'}</p>}
              </div>
            )) : <p className="empty-state">The provider has not returned scorecard details for this match.</p>}
          </section>
          <section className="card provider-detail-card">
            <div className="card-title"><h2>Ball by ball</h2></div>
            {providerBalls.length ? <ol className="provider-ball-list">
              {providerBalls.slice(-60).map((ball, index) => <li className={ball.wicket ? 'provider-wicket' : ''} key={ball.id || ball.seq || index}>
                {formatBall(ball) || 'Delivery details unavailable'}
              </li>)}
            </ol> : commentaryUnavailable
              ? <p className="provider-info" role="status">Ball-by-ball commentary is unavailable for this match.</p>
              : <p className="empty-state">No ball-by-ball deliveries are available yet.</p>}
          </section>
        </div>
      </>}
    </main>
  );
}
