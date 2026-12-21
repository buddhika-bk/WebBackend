const mongoose = require('mongoose');

// A staff member's daily work diary: one entry per person per day.
const attachmentSchema = new mongoose.Schema({
  name: String, stored: String, size: Number, mime: String, kind: { type: String, enum: ['image', 'file'] },
}, { _id: true });

const taskSchema = new mongoose.Schema({
  text: { type: String, required: true, trim: true, maxlength: 300 },
  project: { type: String, trim: true, maxlength: 80, default: '' },
  hours: { type: Number, min: 0, max: 24, default: 0 },
  status: { type: String, enum: ['done', 'in-progress', 'blocked'], default: 'done' },
}, { _id: true });

const diarySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // Sri Lanka calendar day
  tasks: { type: [taskSchema], validate: [(v) => v.length >= 1 && v.length <= 20, 'Add between 1 and 20 tasks.'] },
  summary: { type: String, trim: true, maxlength: 2000, default: '' },
  blockers: { type: String, trim: true, maxlength: 1000, default: '' },
  tomorrow: { type: String, trim: true, maxlength: 1000, default: '' },
  mood: { type: String, enum: ['great', 'good', 'okay', 'tough', ''], default: '' },
  attachments: [attachmentSchema],
}, { timestamps: true });

diarySchema.index({ user: 1, date: 1 }, { unique: true });
diarySchema.index({ date: -1 });
diarySchema.virtual('totalHours').get(function total() {
  return Math.round((this.tasks || []).reduce((s, t) => s + (t.hours || 0), 0) * 100) / 100;
});
diarySchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('DiaryEntry', diarySchema);
