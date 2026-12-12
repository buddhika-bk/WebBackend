const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  conversationId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Conversation',
    required: true,
    index: true
  },
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  senderType: {
    type: String,
    enum: ['user','admin'],
    required: true
  },
  content: {
    type: String,
    default: '',
    trim: true,
    maxlength: 2000
  },
  // Images / documents shared in the chat (stored privately, see utils/privateUploads)
  attachments: [{
    name: String, stored: String, size: Number, mime: String,
    kind: { type: String, enum: ['image', 'file'], default: 'file' },
  }],
  isRead:  { type: Boolean, default: false },
  readAt:  Date
}, { timestamps: true });

messageSchema.index({ conversationId: 1, createdAt: 1 });

module.exports = mongoose.model('Message', messageSchema);