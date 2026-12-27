import { useEffect, useState } from 'react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceDot } from 'recharts';
import { api } from '../services/api.js';

export default function Scorecard() {
  const [data, setData] = useState(null);
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState('');
  const [innings, setInnings] = useState(1);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const load = () => {
      Promise.all([api.get(`/api/matches/demo/scorecard?innings=${innings}`), api.get(`/api/matches/demo/stats?innings=${innings}`)])
        .then(([score, stats]) => { if (active) setData({ score: score.data, stats: stats.data }); })
        .catch(() => { if (active) { setData(null); setError('Unable to load scorecard data'); } });
    };
    load();
    const timer = setInterval(load, 2000);
    return () => { active = false; clearInterval(timer); };
  }, [innings]);
  useEffect(() => {
    let active = true;
    api.get(`/api/matches/demo/innings-summary/${innings}`)
      .then(({ data: result }) => { if (active) { setSummary(result); setSummaryError(''); } })
      .catch((err) => { if (active) setSummaryError(err.response?.data?.error || 'Unable to load innings highlights'); });
    return () => { active = false; };
  }, [innings]);
  useEffect(() => {
    api.get('/api/matches/demo').then(({ data: match }) => setInnings(match.innings)).catch(() => {});
  }, []);
  if (!data) return <main className="loading-page"><div className="skeleton wide" />{error && <div className="form-error">{error}</div>}</main>;
  let cumulativeRuns = 0;
  let cumulativeLegalBalls = 0;
  const chartData = (data.stats.overRuns || []).map((runs, i) => {
    cumulativeRuns += runs;
    cumulativeLegalBalls += data.stats.overLegalBalls?.[i] ?? 6;
    return {
      over: i + 1,
      runs,
      wickets: data.stats.wicketMarkers?.[i] || 0,
      runRate: cumulativeLegalBalls ? Number((cumulativeRuns * 6 / cumulativeLegalBalls).toFixed(2)) : 0
    };
  });
  return <main className="sub-page"><div className="sub-heading"><div><span className="match-type">MATCH CENTRE</span><h1>Scorecard</h1></div></div>
    <div className="innings-switch"><button className={innings === 1 ? 'active' : ''} onClick={() => setInnings(1)}>First innings</button><button className={innings === 2 ? 'active' : ''} onClick={() => setInnings(2)}>Second innings</button></div>
    <div className="scorecard-grid">
      <section className="card"><div className="card-title"><h2>Batting</h2><span>R · B · 4s · 6s · SR</span></div>
        <div className="batting-header"><b>Player</b><b>R</b><b>B</b><b>4s</b><b>6s</b><b>SR</b></div>
        {data.score.batters?.map((p) => <div className={`batting-row ${data.score.currentStriker === p.name ? 'striker' : ''}`} key={p.name}><div><b>{p.name}{data.score.currentStriker === p.name ? ' *' : ''}</b><span>{p.role}</span></div><strong>{p.runs}</strong><span>{p.balls}</span><span>{p.fours || 0}</span><span>{p.sixes || 0}</span><span>{p.balls ? (p.runs * 100 / p.balls).toFixed(1) : '0.0'}</span></div>)}
      </section>
      <section className="card"><div className="card-title"><h2>Bowling</h2><span>O · R · W · Econ</span></div>
        <div className="batting-header"><b>Bowler</b><b>O</b><b>R</b><b>W</b><b>Econ</b></div>
        {data.score.bowlers?.map((p) => <div className="batting-row bowling-row" key={p.name}><div><b>{p.name}</b></div><span>{p.overs}</span><span>{p.runs}</span><strong>{p.wickets}</strong><span>{p.economy}</span></div>)}
      </section>
      <section className="card detail-card"><div className="card-title"><h2>Extras & wickets</h2></div><div className="detail-grid"><span>Extras <b>{data.score.extras.total}</b></span><span>Wides <b>{data.score.extras.wides}</b></span><span>No-balls <b>{data.score.extras.noBalls}</b></span><span>Byes <b>{data.score.extras.byes}</b></span><span>Leg-byes <b>{data.score.extras.legByes}</b></span><span>Boundaries <b>{data.score.boundaries.fours} fours · {data.score.boundaries.sixes} sixes</b></span><span>Dot balls <b>{data.score.dotBallPercentage}%</b></span><span>Partnership <b>{data.score.partnership.runs} ({data.score.partnership.balls})</b></span></div></section>
      <section className="card"><div className="card-title"><h2>Fall of wickets</h2></div>{data.score.fallOfWickets?.length ? data.score.fallOfWickets.map((w, i) => <div className="history-row" key={i}><b>{w.wicket}-{w.runs}</b><span>{w.batter}</span><strong>{w.overs}</strong></div>) : <p className="empty-state">No wickets yet.</p>}</section>
      <section className="card chart-card"><div className="card-title"><h2>Innings highlights</h2><span>{summary?.source === 'ai' ? 'AI verified' : 'Verified match facts'}</span></div>{summaryError ? <div className="form-error" role="alert">{summaryError}</div> : summary?.highlights?.length === 3 ? <ul className="innings-highlights">{summary.highlights.map((highlight, index) => <li key={index}>{highlight}</li>)}</ul> : <p className="empty-state">Highlights will appear when the innings is complete.</p>}</section>
      <section className="card chart-card"><div className="card-title"><h2>Runs per over</h2><span>{data.stats.boundaries.fours} fours · {data.stats.boundaries.sixes} sixes</span></div><ResponsiveContainer width="100%" height={230}><BarChart data={chartData}><CartesianGrid stroke="#1A2940" /><XAxis dataKey="over" /><YAxis /><Tooltip /><Bar dataKey="runs" fill="#22C55E" radius={[5,5,0,0]} />{chartData.filter((point) => point.wickets).map((point) => <ReferenceDot key={point.over} x={point.over} y={point.runs} r={6} fill="#EF4444" stroke="#F8FAFC" />)}</BarChart></ResponsiveContainer></section>
      <section className="card chart-card"><div className="card-title"><h2>Run rate trend</h2><span>Current RR {data.stats.currentRunRate}</span></div><ResponsiveContainer width="100%" height={230}><LineChart data={chartData}><CartesianGrid stroke="#1A2940" /><XAxis dataKey="over" /><YAxis /><Tooltip /><Line type="monotone" dataKey="runRate" stroke="#38BDF8" strokeWidth={3} dot={{ r: 3 }} /></LineChart></ResponsiveContainer></section>
    </div>
  </main>;
}
