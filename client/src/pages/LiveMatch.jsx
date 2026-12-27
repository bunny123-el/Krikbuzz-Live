import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api.js';
import { useLiveMatch } from '../hooks/useLiveMatch.js';
import { cacheScorecard, readCachedScorecard } from '../utils/offlineDb.js';

function overLabel(balls) {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

function getOverGroups(balls, innings) {
  const groups = [];
  for (let over = 1; over <= 20; over++) {
    const deliveries = (balls || []).filter((ball) => ball.innings === innings && ball.over === over);
    const legal = deliveries.filter((ball) => ball.isLegal).slice(0, 6);
    const extras = deliveries.filter((ball) => !ball.isLegal);
    if (deliveries.length) groups.push({ over, deliveries, legal, extras });
  }
  return groups;
}

export default function LiveMatch() {
  const [initial, setInitial] = useState(null);
  const [error, setError] = useState('');
  const [pushMessage, setPushMessage] = useState('');
  useEffect(() => {
    api.get('/api/matches/demo')
      .then(({ data }) => { setInitial(data); cacheScorecard(data).catch(() => {}); })
      .catch(async () => {
        const cached = await readCachedScorecard();
        if (cached) { setInitial(cached.snapshot); setError(`Offline copy from ${new Date(cached.cachedAt).toLocaleString()}`); }
        else setError('Unable to load the live match');
      });
  }, []);
  const live = useLiveMatch(initial);
  const s = live.snapshot || initial;
  if (!s) return <main className="loading-page"><div className="skeleton wide" /><div className="skeleton" /></main>;
  const rr = s.legalBalls ? (s.totalRuns * 6 / s.legalBalls).toFixed(2) : '0.00';
  const ballsLeft = Math.max(0, 120 - (s.legalBalls || 0));
  const runsNeeded = s.target ? Math.max(0, s.target - (s.totalRuns || 0)) : null;
  const rrr = s.target ? (ballsLeft > 0 ? ((runsNeeded * 6) / ballsLeft).toFixed(2) : '0.00') : '—';
  const projectedScore = s.legalBalls ? Math.round((s.totalRuns * 120) / s.legalBalls) : 0;
  const overGroups = getOverGroups(live.recentBalls, s.innings);
  const enableNotifications = async () => {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        setPushMessage('Push notifications are not supported by this browser.');
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setPushMessage('Notification permission was not granted.'); return; }
      const registration = await navigator.serviceWorker.ready;
      const { data } = await api.get('/api/matches/demo/push/vapid-public-key');
      if (!data.publicKey) { setPushMessage('Server VAPID keys are not configured.'); return; }
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: data.publicKey
      });
      await api.post('/api/matches/demo/push/subscribe', subscription.toJSON());
      setPushMessage('Wicket notifications enabled.');
    } catch (err) {
      setPushMessage(err.response?.data?.error || 'Could not enable notifications.');
          }
  };
  return (
    <main className="match-page">
      {live.celebration && <div className="celebration-overlay" role="dialog" aria-label="Match result"><div className="confetti" aria-hidden="true">{Array.from({ length: 24 }).map((_, index) => <i key={index} />)}</div><div className="celebration-card"><span className="trophy">🏆</span><h2>{live.celebration.title}</h2><p>{live.celebration.detail}</p><button type="button" onClick={() => window.location.reload()}>Continue</button></div></div>}
      <div className="match-heading">
        <div><span className="match-type">T20 · DEMO MATCH</span><h1><span>India</span> vs <span>Australia</span></h1></div>
        <div className="match-status-group"><div className={`connection ${live.status}`}><span />{live.status}</div><div className="next-ball"><b>{live.nextDeliverySeconds}</b><span>sec to next ball</span></div></div>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <button className="secondary-button push-button" type="button" onClick={enableNotifications}>Enable wicket alerts</button>
      {pushMessage && <div className="form-message" role="status">{pushMessage}</div>}
      <section className="scoreboard card sticky-scoreboard" aria-live="polite">
        <div className="score-main">
          <div className="team-identity"><span className={`flag large ${s.battingTeam === 'Australia' ? 'aus' : ''}`}>{s.battingTeam === 'Australia' ? 'AU' : 'IN'}</span><div><b>{s.battingTeam || 'India'}</b><span>{s.innings === 2 ? '2nd' : '1st'} innings</span></div></div>
          <div className="main-score"><strong>{s.totalRuns}</strong><b>/ {s.wickets}</b><span>{overLabel(s.legalBalls)} overs</span></div>
        </div>
        <div className="metric-row">
          <article><span>Current RR</span><strong>{rr}</strong></article>
          <article><span>Required RR</span><strong>{rrr}</strong></article>
          <article><span>Projected / Target</span><strong>{projectedScore}{s.target ? ` / ${s.target}` : ''}</strong></article>
          <article><span>Partnership</span><strong>{s.partnership?.runs || 0} ({s.partnership?.balls || 0})</strong></article>
          <article><span>Remaining balls</span><strong>{ballsLeft}</strong></article>
        </div>
      </section>
      <section className="match-layout">
        <div className="left-column">
          <article className="card">
            <div className="card-title"><h2>At the crease</h2><span>Batting</span></div>
            <div className="player-table"><b>Player</b><b>R</b><b>B</b><b>4s</b><b>6s</b><b>SR</b></div>
            {[s.striker, s.nonStriker].filter(Boolean).map((p, i) => <div className="player-table" key={p.name}><span>{p.name}{i === 0 ? ' *' : ''}</span><strong>{p.runs}</strong><span>{p.balls}</span><span>{p.fours || 0}</span><span>{p.sixes || 0}</span><span>{p.balls ? (p.runs * 100 / p.balls).toFixed(1) : '0.0'}</span></div>)}
            {s.bowler && <div className="bowler-strip"><span>Bowling</span><b>{s.bowler.name}</b><strong>{Math.floor((s.bowler.balls || 0) / 6)}.{(s.bowler.balls || 0) % 6}</strong><span>{s.bowler.wickets}/{s.bowler.runs}</span><span>econ {(s.bowler.balls ? (s.bowler.runs * 6 / s.bowler.balls).toFixed(2) : '0.00')}</span></div>}
          </article>
          <article className="card">
            <div className="card-title"><h2>Ball by ball</h2><Link to="/scorecard/demo">Full scorecard</Link></div>
            <div className="over-list" role="region" aria-label="Ball-by-ball overs" tabIndex="0">
              {overGroups.length ? overGroups.map((group) => (
                <div className="over-row" key={group.over}>
                  <div className="over-number">Over {group.over}</div>
                  <div className="over-balls">
                    {Array.from({ length: 6 }).map((_, index) => {
                      const ball = group.legal[index];
                      if (!ball) return <span className="ball pending" key={index}>–</span>;
                      const outcomeClass = ball.wicket ? 'wicket' : ball.runs === 6 ? 'six' : ball.runs === 4 ? 'four' : ball.outcome === 'bye' || ball.outcome === 'leg-bye' ? 'bye' : ball.runs === 0 ? 'dot' : '';
                      const label = ball.wicket ? 'W' : ball.outcome === 'bye' ? 'B' : ball.outcome === 'leg-bye' ? 'LB' : ball.runs === 0 ? '•' : ball.runs;
                      const description = ball.outcome === 'bye' || ball.outcome === 'leg-bye' ? `${ball.extras} ${ball.outcome}` : ball.wicket ? 'Wicket' : `${ball.runs} runs`;
                      return <span className={`ball ${outcomeClass}`} key={ball.seq} title={description} aria-label={description}>{label}</span>;
                    })}
                  </div>
                  <div className="over-run-total">{group.deliveries.reduce((sum, ball) => sum + (ball.runs || 0) + (ball.extras || 0), 0)} runs</div>
                  {group.extras.length > 0 && <div className="extra-balls">{group.extras.map((ball) => <span key={ball.seq}>{ball.outcome === 'wide' ? 'WD' : 'NB'} +{ball.extras}</span>)}</div>}
                </div>
              )) : <p className="empty-state">Waiting for the first over.</p>}
            </div>
            <div className="commentary" aria-live="polite">{live.commentary.at(-1)?.text || (live.recentBalls.at(-1) ? 'Generating ball commentary...' : 'Waiting for the next delivery.')}</div>
          </article>
        </div>
        <aside className="right-column">
          <article className="card panel-link"><span>UPCOMING OVER</span><h2>Predict the next over</h2><Link to="/predictions/demo" className="secondary-button">Make prediction</Link></article>
          <article className="card panel-link"><span>COMMUNITY</span><h2>Fan leaderboard</h2><Link to="/leaderboard/demo" className="secondary-button">View rankings</Link></article>
          <article className="card panel-link"><span>MATCH ASSISTANT</span><h2>Ask about the match</h2><Link to="/ask/demo" className="secondary-button">Open AI</Link></article>
        </aside>
      </section>
    </main>
  );
}
