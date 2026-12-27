import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();
  const submit = async (e) => {
    e.preventDefault(); setError('');
    try { const { data } = await api.post('/api/auth/login', form); login(data.token, data.user); navigate('/match/demo'); }
    catch (err) { setError(err.response?.data?.error || 'Unable to sign in'); }
  };
  return <main className="auth-page"><form className="auth-card" onSubmit={submit}>
    <span className="auth-kicker">WELCOME BACK</span><h1>Sign in to Krikbuzz</h1>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
    <label>Password<div className="password-field"><input type={show ? 'text' : 'password'} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</button></div></label>
    <button className="primary-button full" type="submit">Sign in</button>
    <p>New to Krikbuzz? <Link to="/signup">Create account</Link></p>
  </form></main>;
}
