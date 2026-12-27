import { useEffect, useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLiveMatch } from '../hooks/useLiveMatch.js';

export default function Predictions() {
  const { user } = useAuth();
  const [match, setMatch] = useState(null);
  const [bucket, setBucket] = useState('6-10');
  const [message, setMessage] = useState('');
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [predictionStatus, setPredictionStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const live = useLiveMatch(match);
  const currentMatch = live.snapshot || match;
  useEffect(() => { api.get('/api/matches/demo').then(({ data }) => setMatch(data)).catch(() => setMessage('Unable to load the match')).finally(() => setLoading(false)); }, []);
  useEffect(() => {
    if (!user) return;
    const load = () => api.get('/api/matches/demo/predictions/me').then(({ data }) => setHistory(data.predictions)).catch(() => {});
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [user]);
  useEffect(() => {
    if (!currentMatch) return;
    const loadStatus = () => api.get('/api/matches/demo/predictions/status')
      .then(({ data }) => { setPredictionStatus(data); setStatusError(''); })
      .catch((err) => setStatusError(err.response?.data?.error || 'Unable to check prediction status.'));
    loadStatus();
    const timer = setInterval(loadStatus, 1000);
    return () => clearInterval(timer);
  }, [currentMatch?.cycleId, currentMatch?.innings, currentMatch?.legalBalls]);
  const nextOver = currentMatch ? Math.floor(currentMatch.legalBalls / 6) + 1 : 1;
  const existingPrediction = history.some((prediction) =>
    prediction.innings === currentMatch?.innings &&
    prediction.over === nextOver &&
    prediction.cycleId === currentMatch?.cycleId
  );
  const submit = async () => {
    if (!user) return setMessage('Sign in to submit a prediction.');
    if (!currentMatch || !predictionStatus?.isOpen || existingPrediction) return setMessage('This prediction is locked.');
    try { await api.post('/api/matches/demo/predictions', { innings: currentMatch.innings, over: nextOver, bucket }); setMessage('Prediction locked.'); }
    catch (err) { setMessage(err.response?.data?.error || 'Unable to submit prediction'); }
  };
  const settledHistory = history.filter((prediction) => prediction.settled);
  const accuracy = settledHistory.length ? Math.round(settledHistory.filter((prediction) => prediction.points === 10).length * 100 / settledHistory.length) : 0;
  return <main className="sub-page"><div className="sub-heading"><div><span className="match-type">PREDICT</span><h1>Upcoming over</h1></div><div className="locked-badge"><LockKeyhole size={15} /> {loading ? 'Loading' : predictionStatus?.isOpen ? `Closes in ~${predictionStatus.closesInSeconds}s` : 'Locked'}</div></div>
    {statusError && <div className="form-error" role="alert">{statusError}</div>}
    <div className="prediction-layout"><section className="card prediction-card"><div className="over-number">Over {nextOver}</div><p>How many runs will be scored?</p><div className="buckets">{['0-5', '6-10', '11+'].map((b) => <button key={b} className={bucket === b ? 'selected' : ''} disabled={!predictionStatus?.isOpen || existingPrediction} onClick={() => setBucket(b)}><strong>{b}</strong><span>{b === '0-5' ? 'Low' : b === '6-10' ? 'Moderate' : 'Big over'}</span></button>)}</div><button className="primary-button full" disabled={!predictionStatus?.isOpen || existingPrediction} onClick={submit}>{existingPrediction ? 'Prediction locked' : 'Lock prediction'}</button>{message && <div className="form-message" role="status">{message}</div>}</section>
    <section className="card"><div className="card-title"><h2>Prediction history</h2><span>{accuracy}% accuracy</span></div>{history.length ? history.map((p) => <div className={`history-row ${p.settled ? (p.points === 10 ? 'correct' : p.points === 3 ? 'adjacent' : 'incorrect') : ''}`} key={p.key}><b>Over {p.over}</b><span>{p.bucket}</span><strong>{p.settled ? `${p.points} pts` : 'Pending'}</strong></div>) : <p className="empty-state">No predictions yet.</p>}</section></div>
  </main>;
}
