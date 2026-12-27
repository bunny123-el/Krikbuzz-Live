import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  matchId: String,
  cycleId: Number,
  innings: Number,
  battingTeam: String,
  bowlingTeam: String,
  totalRuns: { type: Number, default: 0 },
  wickets: { type: Number, default: 0 },
  legalBalls: { type: Number, default: 0 },
  target: Number,
  complete: { type: Boolean, default: false },
  result: mongoose.Schema.Types.Mixed
});
export default mongoose.models.Innings || mongoose.model('Innings', schema);
