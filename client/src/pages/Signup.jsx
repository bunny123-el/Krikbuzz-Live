import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Signup() {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();
  const submit = async (e) => {
    e.preventDefault();
    if (form.password !== form.confirm) return setError('Passwords do not match');
    try { const { data } = await api.post('/api/auth/signup', { name: form.name, email: form.email, password: form.password }); login(data.token, data.user); navigate('/match/demo'); }
    catch (err) { setError(err.response?.data?.error || 'Unable to create account'); }
  };
  return <main className="auth-page"><form className="auth-card" onSubmit={submit}>
    <span className="auth-kicker">JOIN THE CROWD</span><h1>Create account</h1>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Full name<input required minLength="2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
    <label>Email<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
    <label>Password<input type="password" required minLength="8" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
    <label>Confirm password<input type="password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} /></label>
    <button className="primary-button full" type="submit">Create account</button>
    <p>Already have an account? <Link to="/login">Sign in</Link></p>
  </form></main>;
}
