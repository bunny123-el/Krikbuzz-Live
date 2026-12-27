import { useEffect, useState } from 'react';
import { api } from '../services/api.js';

export default function Admin() {
  const [match, setMatch] = useState(null);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState(null);
  useEffect(() => {
    api.get('/api/matches/demo').then(({ data }) => setMatch(data));
    api.get('/api/matches/demo/admin/status').then(({ data }) => setStatus(data)).catch(() => setStatus(null));
  }, []);
  const simulate = async () => {
    try { const { data } = await api.post('/api/matches/demo/simulate'); setMessage(`Simulator: ${data.status}`); }
    catch (err) { setMessage(err.response?.data?.error || 'Request failed'); }
  };
  return <main className="sub-page"><div className="sub-heading"><div><span className="match-type">ADMIN</span><h1>Simulator control</h1></div></div>
    <section className="admin-grid"><article className="card"><span>Match status</span><h2>{match?.status || 'Loading'}</h2><p>Demo match · Cycle {match?.cycleId || 1}</p></article><article className="card"><span>Delivery interval</span><h2>2 seconds</h2><p>Automatic background simulation</p></article><article className="card"><span>Connected users</span><h2>{status?.connectedUsers ?? '—'}</h2><p>Native WebSocket fans</p></article><article className="card"><span>Action</span><button className="primary-button" onClick={simulate}>Confirm running</button>{message && <p>{message}</p>}</article></section>
  </main>;
}
