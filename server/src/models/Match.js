import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema({
  name: String,
  shortName: String,
  players: [{ name: String, role: String }]
}, { _id: false });

const matchSchema = new mongoose.Schema({
  matchId: { type: String, unique: true, required: true },
  teamA: teamSchema,
  teamB: teamSchema,
  status: { type: String, enum: ['scheduled', 'live', 'completed'], default: 'live' },
  cycleId: { type: Number, default: 1 },
  innings: { type: Number, default: 1 },
  inningsState: { type: mongoose.Schema.Types.Mixed, default: {} },
  result: mongoose.Schema.Types.Mixed,
  lastSeq: { type: Number, default: 100 }
}, { timestamps: true });

export default mongoose.models.Match || mongoose.model('Match', matchSchema);
