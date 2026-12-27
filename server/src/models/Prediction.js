import mongoose from 'mongoose';

const predictionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  matchId: { type: String, required: true },
  cycleId: { type: Number, required: true },
  innings: { type: Number, required: true },
  over: { type: Number, required: true },
  bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
  actualRuns: Number,
  points: Number,
  settled: { type: Boolean, default: false }
}, { timestamps: true });

predictionSchema.index({ userId: 1, matchId: 1, cycleId: 1, innings: 1, over: 1 }, { unique: true });
export default mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);
