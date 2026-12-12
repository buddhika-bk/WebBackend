const mongoose = require('mongoose');
const { DEFAULT_ROLES, KEYS, PERM_VERSION, migrate } = require('../utils/permissions');

const staffRoleSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 40 },
  description: { type: String, trim: true, maxlength: 200, default: '' },
  color: { type: String, default: '#5e5ce6' },
  permissions: [{ type: String, enum: KEYS }],
  builtIn: { type: Boolean, default: false },
  permVersion: { type: Number, default: PERM_VERSION },
}, { timestamps: true });

// Create the four default roles the first time (never overwrites admin edits).
staffRoleSchema.statics.ensureDefaults = async function ensureDefaults() {
  await Promise.all(DEFAULT_ROLES.map((r) => this.updateOne(
    { key: r.key },
    { $setOnInsert: { ...r, builtIn: true, permVersion: PERM_VERSION } },
    { upsert: true },
  )));
  // One-time upgrade of roles saved under an older permission list
  const old = await this.find({ $or: [{ permVersion: { $exists: false } }, { permVersion: { $lt: PERM_VERSION } }] });
  for (const role of old) {
    role.permissions = migrate(role);
    role.permVersion = PERM_VERSION;
    await role.save();
  }
  return old.length;
};

module.exports = mongoose.model('StaffRole', staffRoleSchema);
