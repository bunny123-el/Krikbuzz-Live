import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { connectDatabase } from '../src/config/db.js';
import User from '../src/models/User.js';

if (!process.env.MONGODB_URI || !process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
  console.error('MONGODB_URI, ADMIN_EMAIL and ADMIN_PASSWORD are required');
  process.exit(1);
}
await connectDatabase();
const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
await User.findOneAndUpdate(
  { email: process.env.ADMIN_EMAIL.toLowerCase().trim() },
  { name: process.env.ADMIN_NAME || 'Administrator', email: process.env.ADMIN_EMAIL.toLowerCase().trim(), passwordHash, role: 'admin' },
  { upsert: true, new: true, runValidators: true }
);
console.log(`Admin ready: ${process.env.ADMIN_EMAIL}`);
process.exit(0);
