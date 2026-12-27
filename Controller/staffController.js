const User = require('../models/User');
const StaffRole = require('../models/StaffRole');
const { PERMISSIONS, clean } = require('../utils/permissions');
const { audit } = require('../utils/audit');
const { permissionsFor, clearRoleCache } = require('../middleware/authMiddleware');

const slug = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const fail = (res, code, message) => res.status(code).json({ success: false, message });
const COLOR = /^#[0-9a-f]{6}$/i;
// Two roles with the same name (or one called "Admin") would be impossible to tell apart
const nameProblem = async (name, exceptKey) => {
  const n = String(name || '').trim();
  if (!slug(n)) return 'Please give the role a name.';
  if (n.length > 40) return 'The role name can be up to 40 characters.';
  if (['admin', 'administrator'].includes(slug(n))) return '“Admin” is reserved. Choose another role name.';
  const others = await StaffRole.find({ key: { $ne: exceptKey || '' } }).select('key name').lean();
  return others.some((r) => r.key === slug(n) || slug(r.name) === slug(n)) ? 'A role with this name already exists.' : null;
};
const publicStaff = (u) => ({
  _id: u._id, email: u.email, userType: u.userType, staffRole: u.staffRole, staffDetails: u.staffDetails || {}, avatar: u.profile?.avatar,
  isActive: u.isActive, lastLogin: u.lastLogin, createdAt: u.createdAt,
});

// GET /api/staff/me — the signed-in admin/staff member's role and permissions
exports.me = async (req, res) => {
  await StaffRole.ensureDefaults();
  const permissions = await permissionsFor(req.user);
  const role = req.user.userType === 'staff' ? await StaffRole.findOne({ key: req.user.staffRole }).lean() : null;
  res.json({
    success: true,
    isAdmin: req.user.userType === 'admin',
    role: role ? { key: role.key, name: role.name, color: role.color } : null,
    permissions,
  });
};

// GET /api/staff/permissions — the permission catalogue
exports.permissionCatalog = (req, res) => res.json({ success: true, permissions: PERMISSIONS });

// ── Roles ─────────────────────────────────────────────
exports.listRoles = async (req, res) => {
  await StaffRole.ensureDefaults();
  const [roles, counts] = await Promise.all([
    StaffRole.find().sort({ builtIn: -1, createdAt: 1 }).lean(),
    User.aggregate([{ $match: { userType: 'staff' } }, { $group: { _id: '$staffRole', n: { $sum: 1 } } }]),
  ]);
  const by = Object.fromEntries(counts.map((c) => [c._id, c.n]));
  res.json({ success: true, roles: roles.map((r) => ({ ...r, members: by[r.key] || 0 })) });
};

exports.createRole = async (req, res) => {
  const { name, description, color, permissions } = req.body;
  const problem = await nameProblem(name);
  if (problem) return fail(res, 400, problem);
  const key = slug(name);
  const role = await StaffRole.create({ key, name: String(name).trim(), description: String(description || '').trim().slice(0, 200),
    color: COLOR.test(color) ? color : undefined, permissions: clean(permissions, key) });
  clearRoleCache();
  await audit(req, { entity: { type: 'role', id: key }, action: 'role.created', meta: { name: role.name, permissions: role.permissions } });
  res.status(201).json({ success: true, role });
};

exports.updateRole = async (req, res) => {
  const role = await StaffRole.findOne({ key: req.params.key });
  if (!role) return fail(res, 404, 'Role not found.');
  const { name, description, color, permissions } = req.body;
  if (name !== undefined && String(name).trim() !== role.name) {
    const problem = await nameProblem(name, role.key);
    if (problem) return fail(res, 400, problem);
    role.name = String(name).trim();
  }
  if (description !== undefined) role.description = String(description || '').trim().slice(0, 200);
  if (COLOR.test(color)) role.color = color;
  const before = [...role.permissions];
  if (permissions !== undefined) role.permissions = clean(permissions, role.key);
  await role.save();
  clearRoleCache();
  await audit(req, { entity: { type: 'role', id: role.key }, action: 'role.updated',
    meta: { added: role.permissions.filter((p) => !before.includes(p)), removed: before.filter((p) => !role.permissions.includes(p)) } });
  res.json({ success: true, role });
};

exports.deleteRole = async (req, res) => {
  const role = await StaffRole.findOne({ key: req.params.key });
  if (!role) return fail(res, 404, 'Role not found.');
  if (role.builtIn) return fail(res, 400, 'Built-in roles cannot be deleted — you can change their access instead.');
  const members = await User.countDocuments({ userType: 'staff', staffRole: role.key });
  if (members) return fail(res, 400, `Move the ${members} staff member${members === 1 ? '' : 's'} in this role to another role first.`);
  await role.deleteOne();
  clearRoleCache();
  await audit(req, { entity: { type: 'role', id: role.key }, action: 'role.deleted', meta: { name: role.name } });
  res.json({ success: true });
};

// ── Staff members ─────────────────────────────────────
exports.listStaff = async (req, res) => {
  const staff = await User.find({ userType: 'staff' }).sort({ createdAt: -1 }).lean();
  res.json({ success: true, staff: staff.map(publicStaff) });
};

exports.createStaff = async (req, res) => {
  try {
    const { email, password, role, fullName, phone, jobTitle } = req.body;
    if (!email || !fullName) return fail(res, 400, 'Name and email are required.');
    if (!password || String(password).length < 8) return fail(res, 400, 'Set a temporary password of at least 8 characters.');
    if (!(await StaffRole.exists({ key: role }))) return fail(res, 400, 'Please choose a valid role.');
    if (await User.exists({ email: String(email).toLowerCase().trim() })) return fail(res, 400, 'An account with this email already exists.');
    const user = await User.create({
      email, password, userType: 'staff', staffRole: role, isEmailVerified: true,
      staffDetails: { fullName, phone, jobTitle },
    });
    await audit(req, { entity: { type: 'staff', id: String(user._id) }, action: 'staff.created', toState: role, meta: { email: user.email } });
    res.status(201).json({ success: true, staff: publicStaff(user) });
  } catch (e) {
    fail(res, 400, e.errors ? Object.values(e.errors)[0].message : 'Could not register this staff member.');
  }
};

exports.updateStaff = async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, userType: 'staff' }).select('+password');
  if (!user) return fail(res, 404, 'Staff member not found.');
  const { role, fullName, phone, jobTitle, isActive, password } = req.body;
  if (role !== undefined) {
    if (!(await StaffRole.exists({ key: role }))) return fail(res, 400, 'Please choose a valid role.');
    user.staffRole = role;
  }
  user.staffDetails = {
    ...(user.staffDetails?.toObject ? user.staffDetails.toObject() : user.staffDetails || {}), // keep what they filled in on their own profile
    fullName: fullName ?? user.staffDetails?.fullName,
    phone: phone ?? user.staffDetails?.phone,
    jobTitle: jobTitle ?? user.staffDetails?.jobTitle,
  };
  if (isActive !== undefined) user.isActive = !!isActive;
  if (password) {
    if (String(password).length < 8) return fail(res, 400, 'The new password must be at least 8 characters.');
    user.password = password;
  }
  const changes = Object.keys(req.body).filter((k) => k !== 'password');
  await user.save();
  await audit(req, { entity: { type: 'staff', id: String(user._id) }, action: 'staff.updated', toState: user.staffRole,
    meta: { email: user.email, changed: changes, passwordReset: !!password, isActive: user.isActive } });
  res.json({ success: true, staff: publicStaff(user) });
};

exports.deleteStaff = async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, userType: 'staff' });
  if (!user) return fail(res, 404, 'Staff member not found.');
  await user.deleteOne();
  await require('./privateMoneyController').eraseFor(user._id); // nobody else can ever open their private notes
  await audit(req, { entity: { type: 'staff', id: String(user._id) }, action: 'staff.deleted', meta: { email: user.email, role: user.staffRole } });
  res.json({ success: true });
};

// GET /api/staff/directory — active staff for picking project team members (admin or Project Manager)
exports.directory = async (req, res) => {
  const [staff, roles] = await Promise.all([
    User.find({ userType: 'staff', isActive: true }).select('email staffRole staffDetails').sort({ 'staffDetails.fullName': 1 }).lean(),
    StaffRole.find().select('key name color').lean(),
  ]);
  res.json({ success: true, staff: staff.map((u) => ({ _id: u._id, email: u.email, name: u.staffDetails?.fullName || u.email, jobTitle: u.staffDetails?.jobTitle, staffRole: u.staffRole })), roles });
};

// GET /api/staff/audit — team & role changes (admin)
exports.teamAudit = async (req, res) => {
  const AuditLog = require('../models/AuditLog');
  const entries = await AuditLog.find({ 'entity.type': { $in: ['role', 'staff'] } }).sort({ at: -1 }).limit(200).lean();
  res.json({ success: true, entries });
};
