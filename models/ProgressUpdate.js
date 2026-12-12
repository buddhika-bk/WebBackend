const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema({
  name: String, stored: String, size: Number, mime: String, kind: { type: String, enum: ['image', 'file'] },
}, { _id: true });

// Progress submitted by a developer/designer.
// submitted → (supervisor) verified → (project manager) approved → visible to the client.
// Either reviewer can send it back (changes_requested); the PM can also reject.
const progressUpdateSchema = new mongoose.Schema({
  project:     { type: mongoose.Schema.Types.ObjectId, ref: 'Package', required: true, index: true },
  author:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  authorRole:  String,                         // project role at submission
  summary:     { type: String, required: true, trim: true, maxlength: 4000 },
  progress:    { type: Number, min: 0, max: 100, required: true },
  attachments: [attachmentSchema],
  status: { type: String, enum: ['submitted', 'verified', 'approved', 'changes_requested', 'rejected'], default: 'submitted', index: true },
  previous:    { type: mongoose.Schema.Types.ObjectId, ref: 'ProgressUpdate' }, // resubmission of
  verifiedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  verifiedAt:  Date,
  verifyComment: String,
  reviewedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt:  Date,
  reviewComment: String,
  history: [{
    action: String, by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, role: String, at: { type: Date, default: Date.now }, comment: String,
  }],
}, { timestamps: true });

module.exports = mongoose.model('ProgressUpdate', progressUpdateSchema);
