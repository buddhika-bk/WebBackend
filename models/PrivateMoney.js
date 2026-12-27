const mongoose = require('mongoose');

// Cashvero: a person's own money notes (customers and team members). "data" is encrypted (utils/privateVault.js): amounts, titles and notes
// are never stored in readable form, and every query must filter by owner.
const owner = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true };

const recordSchema = new mongoose.Schema({
  owner: { ...owner, index: true },
  kind: { type: String, enum: ['entry', 'schedule', 'budget', 'goal', 'debt'], required: true },
  data: { type: String, required: true },
}, { timestamps: true });

const vaultSchema = new mongoose.Schema({
  owner: { ...owner, unique: true },
  key: { type: String, required: true }, // this person's data key, itself encrypted
  salt: String,                          // set while a PIN is on
  version: { type: Number, default: 1 }, // changes with the PIN, which ends older unlocks
  fails: { type: Number, default: 0 },
  lockedUntil: Date,
}, { timestamps: true });

module.exports = {
  PrivateRecord: mongoose.model('PrivateRecord', recordSchema),
  PrivateVault: mongoose.model('PrivateVault', vaultSchema),
};
