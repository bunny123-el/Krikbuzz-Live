import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLiveMatch } from '../hooks/useLiveMatch.js';

export default function ChatPage() {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState('');
  const [connectedUsers, setConnectedUsers] = useState(0);
  const { user } = useAuth();
  const bottom = useRef(null);
  const live = useLiveMatch({ recentBalls: [] });
  useEffect(() => { api.get('/api/matches/demo/chat').then(({ data }) => setMessages(data.messages)); }, []);
  useEffect(() => {
    const load = () => api.get('/api/matches/demo/stats').then(({ data }) => setConnectedUsers(data.connectedUsers || 0)).catch(() => {});
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!live.chat.length) return;
    setMessages((current) => {
      const ids = new Set(current.map((message) => message.id));
      return [...current, ...live.chat.filter((message) => !ids.has(message.id))];
    });
  }, [live.chat]);
  useEffect(() => bottom.current?.scrollIntoView({ behavior: 'smooth' }), [messages]);
  const send = async (e) => {
    e.preventDefault();
    if (!user) return setFeedback('Sign in to join the chat.');
    try { const { data } = await api.post('/api/matches/demo/chat', { text }); setMessages((m) => [...m, data]); setText(''); setFeedback(''); }
    catch (err) { setFeedback(err.response?.data?.error || 'Unable to send'); }
  };
  return <main className="sub-page chat-page"><div className="sub-heading"><div><span className="match-type">LIVE ROOM</span><h1>Fan chat</h1></div><div className="chat-count">{connectedUsers} connected</div></div>
    <section className="chat-card card"><div className="messages">{messages.map((m) => <article className="message" key={m.id}><div className="avatar">{m.username?.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase()}</div><div><b>{m.username}</b><time>{new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time><p>{m.text}</p></div></article>)}<div ref={bottom}/></div>
      {feedback && <div className="form-message" role="status">{feedback}</div>}
      <div className="emoji-row" aria-label="Emoji shortcuts">{['👍','😂','🔥','👏','🏏','⚡'].map((emoji) => <button type="button" key={emoji} onClick={() => setText((value) => `${value}${emoji}`)}>{emoji}</button>)}</div>
      <form className="chat-input" onSubmit={send}><input aria-label="Chat message" maxLength="500" placeholder="Share your thoughts..." value={text} onChange={(e) => setText(e.target.value)} /><button aria-label="Send message"><Send size={18} /></button></form>
    </section>
  </main>;
}
