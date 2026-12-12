const AuditLog = require('../models/AuditLog');

const nameOf = (u) => u?.staffDetails?.fullName
  || [u?.personalDetails?.firstName, u?.personalDetails?.lastName].filter(Boolean).join(' ')
  || u?.businessDetails?.companyName
  || u?.email;

// Write one audit entry. Never throws: a failed audit write is logged, not shown to the user.
const audit = async (req, entry) => {
  try {
    const u = req.user;
    await AuditLog.create({
      actor: u ? { id: u._id, name: nameOf(u), email: u.email, type: u.userType, role: u.staffRole } : undefined,
      ip: req.ip,
      userAgent: req.get?.('user-agent'),
      ...entry,
    });
  } catch (e) {
    console.error('[audit] write failed:', e.message);
  }
};

module.exports = { audit, nameOf };
