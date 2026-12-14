const AuditLog = require('../models/AuditLog');
const { audit } = require('../utils/audit');
const { memberRoleFor, leadsProject } = require('../middleware/authMiddleware');
const Package   = require('../models/Package');
const User      = require('../models/User');
const sendEmail = require('../utils/sendEmail');
const emailTmpl = require('../utils/emailTemplates');
const multer    = require('multer');
const path      = require('path');
const fs        = require('fs');
const bank      = require('../utils/bankDetails');
const { viewInvoice } = require('../utils/invoiceView');

// ── Multer setup ──────────────────────────────────────
const makeDir = (dir) => { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); };

const agreementStorage = multer.diskStorage({
  destination: (req, file, cb) => { makeDir('uploads/agreements'); cb(null, 'uploads/agreements'); },
  filename:    (req, file, cb) => cb(null, `ag_${Date.now()}${path.extname(file.originalname)}`)
});
const signatureStorage = multer.diskStorage({
  destination: (req, file, cb) => { makeDir('uploads/signatures'); cb(null, 'uploads/signatures'); },
  filename:    (req, file, cb) => cb(null, `sig_${Date.now()}${path.extname(file.originalname)}`)
});

const fileFilter = (allowed) => (req, file, cb) => {
  if (allowed.includes(path.extname(file.originalname).toLowerCase())) cb(null, true);
  else cb(new Error('Invalid file type'));
};

exports.uploadAgreement  = multer({ storage: agreementStorage, limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: fileFilter(['.pdf','.doc','.docx','.png','.jpg','.jpeg']) }).single('file');
exports.uploadSignature  = multer({ storage: signatureStorage, limits: { fileSize: 2 * 1024 * 1024 }, fileFilter: fileFilter(['.png','.jpg','.jpeg']) }).single('signature');

// ── USER: get my packages ─────────────────────────────
// Internal fields customers never receive
const CLIENT_HIDDEN = '-adminNotes -members -holdInfo.adminNotes -progressNotes.updatedBy';

// What a customer may see of their own project
const clientView = (pkg) => {
  const o = typeof pkg.toObject === 'function' ? pkg.toObject() : { ...pkg };
  delete o.adminNotes; delete o.members;
  if (o.holdInfo) delete o.holdInfo.adminNotes;
  o.progressNotes = (o.progressNotes || []).map(({ updatedBy, ...n }) => n);
  o.invoices = (o.invoices || []).map((i) => viewInvoice(i, { client: true }));
  o.bank = bank;
  return o;
};
exports.clientView = clientView;

exports.getMyPackages = async (req, res) => {
  try {
    const packages = await Package.find({ userId: req.user._id }).select(CLIENT_HIDDEN).sort({ createdAt: -1 });
    res.json({ success: true, packages: packages.map(clientView) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── USER: get single package ──────────────────────────
exports.getMyPackage = async (req, res) => {
  try {
    const pkg = await Package.findOne({ _id: req.params.id, userId: req.user._id }).select(CLIENT_HIDDEN);
    if (!pkg) return res.status(404).json({ success: false, message: 'Project not found' });
    res.json({ success: true, package: clientView(pkg) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── USER: sign or reject agreement ───────────────────
exports.respondAgreement = async (req, res) => {
  try {
    const { agreementId, action, signatureType, signatureData, rejectionReason } = req.body;
    const pkg = await Package.findOne({ _id: req.params.id, userId: req.user._id });
    if (!pkg) return res.status(404).json({ success: false, message: 'Package not found' });

    const ag = pkg.agreements.id(agreementId);
    if (!ag) return res.status(404).json({ success: false, message: 'Agreement not found' });
    if (ag.status !== 'pending') return res.status(400).json({ success: false, message: 'Agreement already processed' });

    if (action === 'reject') {
      ag.status          = 'rejected';
      ag.rejectedAt      = new Date();
      ag.rejectionReason = rejectionReason || '';
    } else {
      ag.status        = 'confirmed';
      ag.confirmedAt   = new Date();
      ag.signedAt      = new Date();
      ag.signatureType = signatureType;

      if (signatureType === 'digital' && signatureData) {
        ag.signatureData = signatureData;
      } else if (signatureType === 'image' && req.file) {
        ag.signatureData = `/uploads/signatures/${req.file.filename}`;
      }
    }

    await pkg.save();
    await audit(req, { projectId: pkg._id, entity: { type: 'agreement', id: String(ag._id) },
      action: action === 'reject' ? 'agreement.declined' : 'agreement.signed', fromState: 'pending', toState: ag.status,
      comment: action === 'reject' ? rejectionReason : undefined, meta: { method: ag.signatureType } });

    // Notify admin
    const user      = await User.findById(req.user._id);
    const adminUser = await User.findOne({ userType: 'admin' });
    if (adminUser) {
      if (action === 'reject') {
        const ed = emailTmpl.agreementRejected(adminUser.email, user, ag, rejectionReason);
        sendEmail({ email: adminUser.email, ...ed }).catch(() => {});
      } else {
        const ed = emailTmpl.agreementSigned(adminUser.email, user, ag, pkg);
        sendEmail({ email: adminUser.email, ...ed }).catch(() => {});
      }
    }

    res.json({ success: true, message: action === 'reject' ? 'Agreement rejected' : 'Agreement signed', package: clientView(pkg) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: get all packages ───────────────────────────
// Hide invoices / agreements from staff whose role cannot view them
const redact = (req, pkg) => {
  const perms = req.permissions || [];
  const o = typeof pkg.toObject === 'function' ? pkg.toObject() : pkg;
  if (!perms.includes('invoices.view')) { delete o.invoices; o.invoicesHidden = true; }
  else { o.invoices = (o.invoices || []).map((i) => viewInvoice(i)); o.bank = bank; }
  if (!perms.includes('agreements.view')) { delete o.agreements; o.agreementsHidden = true; }
  if (!perms.includes('projects.client')) {
    delete o.price; delete o.clientName; delete o.adminNotes;
    o.userId = null; o.clientHidden = true;
  }
  o.myProjectRole = req.user.userType === 'admin' ? 'admin' : memberRoleFor(o, req.user._id);
  o.canLead = leadsProject(req.user, o.myProjectRole);
  return o;
};
exports.redact = redact;

exports.adminGetAll = async (req, res) => {
  try {
    const filter = {};
    if (req.query.userId)   filter.userId   = req.query.userId;
    if (req.query.status)   filter.status   = req.query.status;
    if (req.query.category) filter.category = req.query.category;

    // Staff only see projects they are an active member of
    if (req.user.userType !== 'admin') filter.members = { $elemMatch: { user: req.user._id, active: true } };

    const packages = await Package.find(filter)
      .populate('userId', 'email userType personalDetails businessDetails')
      .populate('members.user', 'email staffRole staffDetails userType')
      .sort({ createdAt: -1 });

    res.json({ success: true, packages: packages.map((p) => redact(req, p)) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: get one package ────────────────────────────
exports.adminGetOne = async (req, res) => {
  try {
    const pkg = await Package.findById(req.params.id)
      .populate('userId', 'email userType personalDetails businessDetails')
      .populate('members.user', 'email staffRole staffDetails userType');
    if (!pkg) return res.status(404).json({ success: false, message: 'Project not found' });
    res.json({ success: true, package: redact(req, pkg) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: create package ─────────────────────────────
exports.adminCreate = async (req, res) => {
  try {
    const user = await User.findById(req.body.userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    // Only plain project fields can be set here; team, invoices and agreements have their own actions
    const ALLOWED = ['userId', 'title', 'description', 'category', 'status', 'price', 'features', 'startDate',
      'expiryDate', 'tasks', 'projectTitle', 'clientName', 'deadline', 'adminNotes'];
    const data = Object.fromEntries(ALLOWED.filter((k) => req.body[k] !== undefined).map((k) => [k, req.body[k]]));
    // A staff member who opens a project joins its team, so they can keep working on it
    if (req.user.userType === 'staff') {
      const map = { 'project-manager': 'pm', supervisor: 'supervisor', designer: 'designer' };
      data.members = [{ user: req.user._id, role: map[req.user.staffRole] || 'developer', addedBy: req.user._id }];
    }
    const pkg = await Package.create(data);
    await audit(req, { projectId: pkg._id, entity: { type: 'project', id: String(pkg._id) }, action: 'project.created', toState: pkg.status, meta: { title: pkg.title, client: String(user._id) } });
    if (data.members) await audit(req, { projectId: pkg._id, entity: { type: 'member', id: String(req.user._id) }, action: 'member.assigned', toState: data.members[0].role, comment: 'Joined as creator' });

    const ed = emailTmpl.packageAssigned(user, pkg);
    sendEmail({ email: user.email, ...ed }).catch(() => {});

    res.status(201).json({ success: true, package: pkg });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: update progress ────────────────────────────
exports.adminUpdateProgress = async (req, res) => {
  try {
    const { progress, status, note, tasks, recentUpdates } = req.body;
    const pkg = await Package.findById(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Project not found' });

    const before = { progress: pkg.progress, status: pkg.status };
    if (progress !== undefined) pkg.progress = progress;
    if (status)        pkg.status  = status;
    if (tasks)         pkg.tasks   = tasks;
    if (recentUpdates) pkg.recentUpdates = recentUpdates;
    if (note) pkg.progressNotes.push({ note, updatedBy: req.user._id, updatedAt: new Date() });

    await pkg.save();
    await audit(req, { projectId: pkg._id, entity: { type: 'progress', id: String(pkg._id) }, action: 'progress.updated',
      fromState: before.status, toState: pkg.status, comment: note, meta: { progressFrom: before.progress, progressTo: pkg.progress } });
    await pkg.populate('userId', 'email userType personalDetails businessDetails');

    const user = await User.findById(pkg.userId);
    if (user) {
      const ed = emailTmpl.packageUpdated(user, pkg, note);
      sendEmail({ email: user.email, ...ed }).catch(() => {});
    }

    res.json({ success: true, package: redact(req, pkg) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: add agreement ──────────────────────────────
exports.adminAddAgreement = async (req, res) => {
  try {
    const pkg = await Package.findById(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Project not found' });

    let terms = [];
    try { terms = JSON.parse(req.body.terms || '[]'); } catch { terms = (req.body.terms || '').split('\n').filter(Boolean); }

    const agData = { title: req.body.title, description: req.body.description, terms, status: 'pending' };
    if (req.body.expiryDate) agData.expiryDate = req.body.expiryDate;
    if (req.file) { agData.fileUrl = `/uploads/agreements/${req.file.filename}`; agData.fileName = req.file.originalname; }

    pkg.agreements.push(agData);
    await pkg.save();
    const agAdded = pkg.agreements[pkg.agreements.length - 1];
    await audit(req, { projectId: pkg._id, entity: { type: 'agreement', id: String(agAdded._id) }, action: 'agreement.sent', toState: 'pending', meta: { title: agAdded.title, file: agAdded.fileName } });

    const user = await User.findById(pkg.userId);
    if (user) {
      const ag = pkg.agreements[pkg.agreements.length - 1];
      const ed = emailTmpl.agreementReady(user, ag, pkg);
      sendEmail({ email: user.email, ...ed }).catch(() => {});
    }

    res.json({ success: true, package: redact(req, pkg) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: update hold ────────────────────────────────
exports.adminUpdateHold = async (req, res) => {
  try {
    const pkg = await Package.findById(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Project not found' });

    const wasOnHold = !!pkg.holdInfo?.isOnHold;
    pkg.holdInfo = { ...(pkg.holdInfo?.toObject?.() || {}), ...req.body };
    await pkg.save();
    await audit(req, { projectId: pkg._id, entity: { type: 'hold', id: String(pkg._id) }, action: 'project.hold_updated',
      fromState: wasOnHold ? 'on-hold' : 'active', toState: pkg.holdInfo.isOnHold ? 'on-hold' : 'active', comment: pkg.holdInfo.reason });
    res.json({ success: true, package: redact(req, pkg) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: delete package ─────────────────────────────
exports.adminDelete = async (req, res) => {
  try {
    const pkg = await Package.findByIdAndDelete(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Project not found' });
    await audit(req, { projectId: pkg._id, entity: { type: 'project', id: String(pkg._id) }, action: 'project.deleted', fromState: pkg.status, meta: { title: pkg.title } });
    res.json({ success: true, message: 'Package deleted' });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── PROJECT TEAM ──────────────────────────────────────
const TEAM_ROLES = ['pm', 'developer', 'supervisor', 'designer'];
const loadTeam = (id) => Package.findById(id).populate('members.user', 'email staffRole staffDetails userType');

// POST /api/packages/admin/:id/members  { user, role }
exports.adminAddMember = async (req, res) => {
  try {
    const { user: userId, role } = req.body;
    if (!TEAM_ROLES.includes(role)) return res.status(400).json({ success: false, message: 'Choose a valid project role.' });
    // Assigning or replacing the project manager is an admin decision
    if (role === 'pm' && req.user.userType !== 'admin') return res.status(403).json({ success: false, message: 'Only an admin can assign the project manager.' });

    const staff = await User.findOne({ _id: userId, userType: 'staff', isActive: true });
    if (!staff) return res.status(400).json({ success: false, message: 'Choose an active staff member.' });

    const pkg = await Package.findById(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Project not found' });
    if (pkg.members.some((m) => m.active && String(m.user) === String(staff._id))) {
      return res.status(400).json({ success: false, message: 'This person is already on the project team.' });
    }

    pkg.members.push({ user: staff._id, role, addedBy: req.user._id });
    await pkg.save();
    await audit(req, { projectId: pkg._id, entity: { type: 'member', id: String(staff._id) }, action: 'member.assigned', toState: role,
      meta: { name: staff.staffDetails?.fullName || staff.email } });

    const fresh = await loadTeam(pkg._id);
    res.status(201).json({ success: true, members: fresh.members });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// DELETE /api/packages/admin/:id/members/:userId
exports.adminRemoveMember = async (req, res) => {
  try {
    const pkg = await Package.findById(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Project not found' });
    const m = pkg.members.find((x) => x.active && String(x.user) === String(req.params.userId));
    if (!m) return res.status(404).json({ success: false, message: 'This person is not on the project team.' });
    if (m.role === 'pm' && req.user.userType !== 'admin') return res.status(403).json({ success: false, message: 'Only an admin can remove the project manager.' });

    // Members are deactivated, not erased, so history keeps who worked on the project
    m.active = false;
    m.removedBy = req.user._id;
    m.removedAt = new Date();
    await pkg.save();
    await audit(req, { projectId: pkg._id, entity: { type: 'member', id: String(m.user) }, action: 'member.removed', fromState: m.role, comment: req.body?.reason });

    const fresh = await loadTeam(pkg._id);
    res.json({ success: true, members: fresh.members });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// GET /api/packages/admin/:id/audit — newest first
exports.adminAudit = async (req, res) => {
  try {
    const entries = await AuditLog.find({ projectId: req.params.id }).sort({ at: -1 }).limit(200).lean();
    res.json({ success: true, entries });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};
