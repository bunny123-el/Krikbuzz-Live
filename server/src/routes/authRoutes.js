import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import User from '../models/User.js';
import { memoryStore } from '../utils/store.js';
import { signToken } from '../middlewares/auth.js';
import { memoryAuthLimiter } from '../middlewares/rateLimit.js';

const router = Router();
const credentialsSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(8).max(128)
});

function publicUser(user) {
  return { id: String(user._id || user.id), name: user.name, email: user.email, role: user.role };
}

router.post('/signup', memoryAuthLimiter, async (req, res, next) => {
  try {
    const schema = credentialsSchema.extend({ name: z.string().trim().min(2).max(80) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    const { name, email, password } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 12);
    let user;
    if (global.__mongoReady) {
      try { user = await User.create({ name, email, passwordHash, role: 'fan' }); }
      catch (error) {
        if (error.code === 11000) return res.status(409).json({ error: 'Email already registered' });
        throw error;
      }
    } else {
      if (memoryStore.users.some((u) => u.email === email)) return res.status(409).json({ error: 'Email already registered' });
      user = { id: crypto.randomUUID(), name, email, passwordHash, role: 'fan', createdAt: new Date() };
      memoryStore.users.push(user);
    }
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (error) { next(error); }
});

router.post('/login', memoryAuthLimiter, async (req, res, next) => {
  try {
    const parsed = credentialsSchema.omit({ name: true }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    const { email, password } = parsed.data;
    let user;
    if (global.__mongoReady) user = await User.findOne({ email }).select('+passwordHash');
    else user = memoryStore.users.find((u) => u.email === email);
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (error) { next(error); }
});

export default router;
