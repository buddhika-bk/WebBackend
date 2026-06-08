const mongoose = require('mongoose');

const conversationSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true
  },
  userType: {
    type: String,
    enum: ['personal','business'],
    required: true
  },
  lastMessage: {
    content:    String,
    createdAt:  Date,
    senderType: String
  },
  unreadByAdmin: { type: Number, default: 0 },
  unreadByUser:  { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.model('Conversation', conversationSchema);