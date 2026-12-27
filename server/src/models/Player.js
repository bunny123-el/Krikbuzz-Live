import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  matchId: String,
  playerId: String,
  name: String,
  team: String,
  batting: { runs: { type: Number, default: 0 }, balls: { type: Number, default: 0 }, fours: { type: Number, default: 0 }, sixes: { type: Number, default: 0 } },
  bowling: { balls: { type: Number, default: 0 }, runs: { type: Number, default: 0 }, wickets: { type: Number, default: 0 } }
});
export default mongoose.models.Player || mongoose.model('Player', schema);
