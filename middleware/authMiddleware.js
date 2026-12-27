const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Protect routes - verify JWT token
exports.protect = async (req, res, next) => {
  let token;

  // Check for token in headers
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  // Check for token in cookies (optional)
  if (!token && req.cookies && req.cookies.token) {
    token = req.cookies.token;
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route. Please login first.'
    });
  }

  try {
    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Get user from database
    const user = await User.findById(decoded.id).select('-password');
    
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User not found. Invalid token.'
      });
    }

    // Check if user is active
    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Your account has been deactivated. Please contact support.'
      });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        message: 'Invalid token. Please login again.'
      });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Token expired. Please login again.'
      });
    }
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route'
    });
  }
};

// Grant access to specific roles
exports.authorize = (...roles) => {
  return (req, res, next) => {
    // Make sure req.user exists
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'User not authenticated'
      });
    }
    
    if (!roles.includes(req.user.userType)) {
      return res.status(403).json({
        success: false,
        message: `User role ${req.user.userType} is not authorized to access this route. Required roles: ${roles.join(', ')}`
      });
    }
    next();
  };
};

// Check if user is admin
exports.isAdmin = (req, res, next) => {
  // Make sure req.user exists
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'User not authenticated'
    });
  }
  
  if (req.user.userType !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Admin access required'
    });
  }
  next();
};

// ── Role-based access ────────────────────────────────────────────
// Admins pass every check. Staff pass when their role grants ALL listed permissions.
const StaffRole = require('../models/StaffRole');
const roleCache = new Map(); // key -> { perms, at }
const ROLE_TTL = 30 * 1000;

const permissionsFor = async (user) => {
  if (!user) return [];
  if (user.userType === 'admin') return require('../utils/permissions').KEYS;
  if (user.userType !== 'staff' || !user.staffRole) return [];
  const hit = roleCache.get(user.staffRole);
  if (hit && Date.now() - hit.at < ROLE_TTL) return hit.perms;
  const role = await StaffRole.findOne({ key: user.staffRole }).lean();
  const perms = role ? [...role.permissions] : [];
  roleCache.set(user.staffRole, { perms, at: Date.now() });
  return perms;
};
exports.permissionsFor = permissionsFor;
exports.clearRoleCache = () => roleCache.clear();

// Company accounts: admin, or a General Manager / Project Manager whose role has it switched on.
// The role itself is checked too, so no other role gets in whatever is stored for it.
exports.accountsAccess = async (req, res, next) => {
  try {
    const { allowedFor } = require('../utils/permissions');
    const ok = req.user?.userType === 'admin'
      || (req.user?.userType === 'staff' && allowedFor(req.user.staffRole, 'accounts.manage') && (await permissionsFor(req.user)).includes('accounts.manage'));
    if (ok) return next();
    return res.status(403).json({ success: false, message: 'Only an admin, General Manager or Project Manager can open the accounts.' });
  } catch (e) { return next(e); }
};

exports.can = (...needed) => async (req, res, next) => {
  if (!req.user) return res.status(401).json({ success: false, message: 'User not authenticated' });
  try {
    const perms = await permissionsFor(req.user);
    req.permissions = perms;
    if (needed.every((p) => perms.includes(p))) return next();
    return res.status(403).json({ success: false, message: 'Your role does not have access to this.' });
  } catch (e) {
    return res.status(500).json({ success: false, message: 'Could not check permissions.' });
  }
};

// ── Project-level access ─────────────────────────────────────────
// Admins reach every project. Staff only reach projects where they are an active member;
// anything else is answered with 404 so the project's existence isn't revealed.
const memberRoleFor = (pkg, userId) =>
  pkg?.members?.find((m) => m.active && String(m.user?._id || m.user) === String(userId))?.role || null;
exports.memberRoleFor = memberRoleFor;

exports.projectAccess = async (req, res, next) => {
  if (req.user.userType === 'admin') return next();
  try {
    const Package = require('../models/Package');
    const pkg = await Package.findById(req.params.id).select('members').lean();
    const role = memberRoleFor(pkg, req.user._id);
    if (!role) return res.status(404).json({ success: false, message: 'Project not found' });
    req.projectRole = role;
    next();
  } catch (e) {
    return res.status(404).json({ success: false, message: 'Project not found' });
  }
};

// May this team member use their role's project permissions on this project?
// Project Managers only lead the projects where they are the PM. Any other role that an admin has
// given a permission can use it on every project the person is assigned to.
// Always check the permission itself as well: this only answers "on this project?".
const leadsProject = (user, projectRole) => user.userType === 'admin' || projectRole === 'pm'
  || (!!projectRole && user.staffRole !== require('../utils/permissions').PM_ROLE);
exports.leadsProject = leadsProject;

// Use after can(...) and projectAccess
exports.projectManager = (req, res, next) => {
  if (leadsProject(req.user, req.projectRole)) return next();
  return res.status(403).json({ success: false, message: 'Only the project manager or an admin can do this.' });
};
