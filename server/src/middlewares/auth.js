import jwt from 'jsonwebtoken';
import { memoryStore } from '../utils/store.js';
import User from '../models/User.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user._id || user.id), role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  });
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    let user;
    if (global.__mongoReady) user = await User.findById(payload.sub);
    if (!user) user = memoryStore.users.find((u) => u.id === payload.sub);
    if (!user) return res.status(401).json({ error: 'Invalid or expired token' });
    req.user = { id: String(user._id || user.id), name: user.name, email: user.email, role: user.role };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
  next();
}
