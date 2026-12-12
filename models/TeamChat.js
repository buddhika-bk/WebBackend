const mongoose = require('mongoose');
const ObjectId = mongoose.Schema.Types.ObjectId;

// Internal team chat (admins + staff only — customers never reach these routes)
const teamConversationSchema = new mongoose.Schema({
  type:      { type: String, enum: ['direct', 'group'], required: true },
  name:      { type: String, trim: true, maxlength: 60 },      // groups only
  members:   [{ type: ObjectId, ref: 'User', index: true }],
  directKey: { type: String, unique: true, sparse: true },     // "idA:idB" sorted, stops duplicate DMs
  createdBy: { type: ObjectId, ref: 'User' },
  lastMessage: { text: String, at: Date, sender: { type: ObjectId, ref: 'User' } },
  reads:     [{ user: { type: ObjectId, ref: 'User' }, at: Date }],
}, { timestamps: true });

const teamMessageSchema = new mongoose.Schema({
  conversation: { type: ObjectId, ref: 'TeamConversation', required: true, index: true },
  sender:       { type: ObjectId, ref: 'User', required: true },
  text:         { type: String, trim: true, maxlength: 5000 },
  attachments:  [{ name: String, stored: String, size: Number, mime: String, kind: { type: String, enum: ['image', 'file'] } }],
  system:       { type: Boolean, default: false },   // "X created the group" etc.
}, { timestamps: true });
teamMessageSchema.index({ conversation: 1, createdAt: -1 });

module.exports = {
  TeamConversation: mongoose.model('TeamConversation', teamConversationSchema),
  TeamMessage: mongoose.model('TeamMessage', teamMessageSchema),
};
