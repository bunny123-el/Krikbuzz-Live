import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  matchId: String,
  cycleId: Number,
  innings: Number,
  highlights: [String],
  source: { type: String, enum: ['ai', 'fallback'], default: 'fallback' }
}, { timestamps: true });
export default mongoose.models.InningsSummary || mongoose.model('InningsSummary', schema);
