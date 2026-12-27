import { useState } from 'react';
import { Mic, Send, Sparkles } from 'lucide-react';
import { api } from '../services/api.js';

const suggestions = ['Who is the top scorer?', 'What is the current run rate?', 'Who is batting now?', 'How many sixes have been hit?'];

export default function AskAI() {
  const [messages, setMessages] = useState([{ role: 'assistant', text: 'Ask me a grounded question about the live match.' }]);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const ask = async (text) => {
    if (!text.trim()) return;
    setMessages((m) => [...m, { role: 'user', text }]); setQuestion(''); setLoading(true);
    try { const { data } = await api.post('/api/matches/demo/ask', { question: text }); setMessages((m) => [...m, { role: 'assistant', text: data.answer }]); }
    catch { setMessages((m) => [...m, { role: 'assistant', text: 'I could not retrieve the match data.' }]); }
    finally { setLoading(false); }
  };
  const voice = () => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return setMessages((m) => [...m, { role: 'assistant', text: 'Voice input is not supported by this browser.' }]);
    const recognition = new Recognition(); recognition.lang = 'en-IN';
    recognition.onresult = (event) => ask(event.results[0][0].transcript); recognition.start();
  };
  return <main className="sub-page ai-page"><div className="sub-heading"><div><span className="match-type">MATCH AI</span><h1>Ask the match</h1></div><Sparkles className="ai-icon" /></div>
    <section className="ai-card card"><div className="suggestions">{suggestions.map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>
      <div className="conversation">{messages.map((m, i) => <article className={m.role} key={i}><b>{m.role === 'assistant' ? 'Match AI' : 'You'}</b><p>{m.text}</p></article>)}{loading && <article className="assistant"><b>Match AI</b><p className="typing">Thinking...</p></article>}</div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); ask(question); }}><button type="button" aria-label="Voice input" onClick={voice}><Mic size={18} /></button><input aria-label="Ask a question" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask about the live match..." /><button aria-label="Send question" type="submit"><Send size={18} /></button></form>
    </section>
  </main>;
}
