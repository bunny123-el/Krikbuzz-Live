import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  matchId: { type: String, default: 'demo', index: true },
  endpoint: { type: String, required: true },
  keys: {
    p256dh: { type: String, required: true },
    auth: { type: String, required: true }
  }
}, { timestamps: true });

schema.index({ userId: 1, endpoint: 1 }, { unique: true });
export default mongoose.models.PushSubscription || mongoose.model('PushSubscription', schema);
