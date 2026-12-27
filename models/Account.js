const mongoose = require('mongoose');

// Chart of accounts: where company money is kept (asset), owed (liability), put in by the owner (equity),
// earned (income) and spent (expense).
const TYPES = ['asset', 'liability', 'equity', 'income', 'expense'];

// key: accounts the system posts to itself; they can be renamed but not switched off.
const DEFAULTS = [
  { key: 'cash', code: '1000', name: 'Cash in hand', type: 'asset' },
  { key: 'bank', code: '1010', name: 'Bank account', type: 'asset' },
  { code: '2000', name: 'Loans and money we owe', type: 'liability' },
  { code: '3000', name: "Owner's capital", type: 'equity' },
  { key: 'project-income', code: '4000', name: 'Project payments from clients', type: 'income' },
  { code: '4010', name: 'System subscriptions', type: 'income' },
  { code: '4090', name: 'Other income', type: 'income' },
  { key: 'staff-payments', code: '5000', name: 'Staff payments', type: 'expense' },
  { code: '5100', name: 'Software, hosting and domains', type: 'expense' },
  { code: '5200', name: 'Marketing', type: 'expense' },
  { code: '5300', name: 'Office, rent and bills', type: 'expense' },
  { code: '5400', name: 'Travel and transport', type: 'expense' },
  { code: '5900', name: 'Other expenses', type: 'expense' },
];

const accountSchema = new mongoose.Schema({
  key: { type: String },
  code: { type: String, required: true, unique: true, trim: true, match: /^\d{3,6}$/ },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  type: { type: String, enum: TYPES, required: true },
  description: { type: String, trim: true, maxlength: 200, default: '' },
  active: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

accountSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { key: { $type: 'string' } } });

// Fill the chart the first time only, so accounts the team renames or adds are never touched.
accountSchema.statics.ensureDefaults = async function ensureDefaults() {
  const missing = [];
  const empty = !(await this.exists({}));
  for (const a of DEFAULTS) if (empty || (a.key && !(await this.exists({ key: a.key })))) missing.push(a);
  for (const a of missing) {
    try {
      await this.updateOne(a.key ? { key: a.key } : { code: a.code }, { $setOnInsert: a }, { upsert: true });
    } catch (e) { if (e.code !== 11000) throw e; } // another request created it at the same moment
  }
};
accountSchema.statics.TYPES = TYPES;

module.exports = mongoose.model('Account', accountSchema);
