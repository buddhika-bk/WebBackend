const mongoose = require('mongoose');

// One money movement in the company books. Every entry moves an amount from one account (credit) to
// another (debit), so the books always balance. Entries are never edited or deleted: a mistake is
// cancelled with a reason and recorded again.
const KINDS = ['income', 'expense', 'staff-payment', 'transfer'];
const METHODS = ['bank_transfer', 'cash', 'cheque', 'card', 'other'];
const ref = (name) => ({ type: mongoose.Schema.Types.ObjectId, ref: name });

const ledgerSchema = new mongoose.Schema({
  no: { type: String, required: true, unique: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // Sri Lanka calendar day
  kind: { type: String, enum: KINDS, required: true },
  amount: { type: Number, required: true, min: 0.01, max: 1e9 }, // LKR
  debit: { ...ref('Account'), required: true },
  credit: { ...ref('Account'), required: true },
  project: ref('Package'),
  projectTitle: String, // kept if the project is deleted later
  staff: ref('User'),
  staffName: String,    // kept if the staff account is deleted later
  method: { type: String, enum: METHODS, default: 'bank_transfer' },
  reference: { type: String, trim: true, maxlength: 80 },
  note: { type: String, trim: true, maxlength: 300 },
  // invoice:<id> for confirmed client payments, req:<user>:<id> for typed entries: the same thing is never recorded twice
  sourceKey: { type: String, required: true, unique: true },
  // Staff payments: the person's own answer. Empty = sent, waiting for them. 'received' is final.
  answer: { type: String, enum: ['received', 'missing'] },
  answerAt: Date,
  answerNote: { type: String, trim: true, maxlength: 200 },
  createdBy: ref('User'),
  createdByName: String,
  voidedAt: Date,
  voidedBy: ref('User'),
  voidedByName: String,
  voidReason: { type: String, trim: true, maxlength: 200 },
}, { timestamps: true });

ledgerSchema.index({ date: -1, createdAt: -1 });
ledgerSchema.index({ project: 1, date: -1 });
ledgerSchema.index({ staff: 1, date: -1 });
ledgerSchema.statics.KINDS = KINDS;
ledgerSchema.statics.METHODS = METHODS;

module.exports = mongoose.model('LedgerEntry', ledgerSchema);
