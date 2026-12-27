import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema({
  matchId: { type: String, required: true, index: true },
  cycleId: { type: Number, required: true },
  seq: { type: Number, required: true },
  innings: Number,
  over: Number,
  ball: Number,
  batsman: String,
  nonStriker: String,
  bowler: String,
  runs: Number,
  extras: Number,
  outcome: String,
  isLegal: Boolean,
  wicket: Boolean,
  dismissal: String,
  totalRuns: Number,
  totalWickets: Number,
  legalBalls: Number,
  timestamp: { type: Date, default: Date.now },
  commentary: String,
  commentarySource: { type: String, enum: ['ai', 'fallback'] }
}, { timestamps: false });

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
export default mongoose.models.Ball || mongoose.model('Ball', ballSchema);
