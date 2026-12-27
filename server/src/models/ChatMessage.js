import mongoose from 'mongoose';

const chatSchema = new mongoose.Schema({
  matchId: { type: String, required: true, index: true },
  userId: mongoose.Schema.Types.ObjectId,
  username: String,
  text: { type: String, required: true, maxlength: 500 },
  timestamp: { type: Date, default: Date.now }
}, { timestamps: false });

chatSchema.index({ matchId: 1, timestamp: -1 });
export default mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatSchema);
