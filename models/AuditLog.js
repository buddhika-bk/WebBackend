const mongoose = require('mongoose');

// Append-only record of who did what, when. There is no API to change or delete entries,
// and the hooks below refuse updates/deletes made through Mongoose.
const auditLogSchema = new mongoose.Schema({
  at:        { type: Date, default: Date.now, immutable: true },
  actor: {
    id:    { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name:  String,
    email: String,
    type:  { type: String },   // admin | staff | personal | business
    role:  String,   // staff role key at the time (e.g. project-manager)
  },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Package', index: true },
  entity: {
    type: { type: String },  // project | member | invoice | agreement | role | staff ...
    id:   String,
    version: Number,
  },
  action:    { type: String, required: true },   // e.g. project.created, member.assigned
  fromState: String,
  toState:   String,
  comment:   String,
  meta:      mongoose.Schema.Types.Mixed,
  ip:        String,
  userAgent: String,
}, { versionKey: false });

auditLogSchema.index({ at: -1 });

const refuse = function (next) { next(new Error('Audit log entries cannot be changed or deleted')); };
['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace',
 'deleteOne', 'deleteMany', 'findOneAndDelete'].forEach((op) => auditLogSchema.pre(op, refuse));
auditLogSchema.pre('save', function (next) { if (!this.isNew) return refuse(next); next(); });

module.exports = mongoose.model('AuditLog', auditLogSchema);
