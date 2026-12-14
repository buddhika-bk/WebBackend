const Package = require('../models/Package');
const User = require('../models/User');
const ProgressUpdate = require('../models/ProgressUpdate');
const { audit } = require('../utils/audit');
const { leadsProject } = require('../middleware/authMiddleware');
const { toAttachment, sendAttachment, removeFiles } = require('../utils/privateUploads');
const sendEmail = require('../utils/sendEmail');
const emailTmpl = require('../utils/emailTemplates');

const fail = (res, code, message) => res.status(code).json({ success: false, message });
const isAdmin = (req) => req.user.userType === 'admin';
const populate = (q) => q
  .populate('author', 'email staffDetails staffRole')
  .populate('verifiedBy', 'email staffDetails staffRole')
  .populate('reviewedBy', 'email staffDetails staffRole')
  .populate('history.by', 'email staffDetails staffRole userType');
const hasActiveSupervisor = (pkg) => pkg.members?.some((m) => m.active && m.role === 'supervisor');

// GET /api/packages/admin/:id/progress-updates — every project member can follow the review trail
exports.list = async (req, res) => {
  const pkg = await Package.findById(req.params.id).select('members');
  const updates = await populate(ProgressUpdate.find({ project: req.params.id }).sort({ createdAt: -1 }).limit(100));
  res.json({ success: true, updates, me: req.user._id, requiresSupervisor: hasActiveSupervisor(pkg), myProjectRole: isAdmin(req) ? 'admin' : req.projectRole, canLead: leadsProject(req.user, req.projectRole) });
};

// POST /api/packages/admin/:id/progress-updates  (multipart: summary, progress, previous?, files[])
exports.submit = async (req, res) => {
  const files = req.files || [];
  const cleanup = () => removeFiles(files.map(toAttachment('progress')));
  if (!isAdmin(req) && !['developer', 'designer', 'pm'].includes(req.projectRole) && !leadsProject(req.user, req.projectRole)) {
    cleanup(); return fail(res, 403, 'Only developers and designers on this project can submit progress.');
  }
  const summary = String(req.body.summary || '').trim();
  const progress = Number(req.body.progress);
  if (!summary) { cleanup(); return fail(res, 400, 'Describe the work done.'); }
  if (!Number.isFinite(progress) || progress < 0 || progress > 100) { cleanup(); return fail(res, 400, 'Progress must be between 0 and 100.'); }

  let previous;
  if (req.body.previous) {
    previous = await ProgressUpdate.findOne({ _id: req.body.previous, project: req.params.id, status: 'changes_requested' });
    if (!previous) { cleanup(); return fail(res, 400, 'Only an update that was sent back can be resubmitted.'); }
  }

  const upd = await ProgressUpdate.create({
    project: req.params.id, author: req.user._id, authorRole: isAdmin(req) ? 'admin' : req.projectRole,
    summary, progress, attachments: files.map(toAttachment('progress')), previous: previous?._id,
    history: [{ action: previous ? 'resubmitted' : 'submitted', by: req.user._id, role: req.projectRole || 'admin' }],
  });
  await audit(req, { projectId: upd.project, entity: { type: 'progress_update', id: String(upd._id) }, action: previous ? 'progress.resubmitted' : 'progress.submitted',
    toState: 'submitted', meta: { progress, files: upd.attachments.length, previous: previous && String(previous._id) } });
  res.status(201).json({ success: true, update: await populate(ProgressUpdate.findById(upd._id)) });
};

// POST /api/packages/admin/:id/progress-updates/:uid/review  { action, comment }
//   supervisor: verify | send_back            (status must be submitted)
//   PM / admin: approve | send_back | reject   (status verified; or submitted when the team has no supervisor)
exports.review = async (req, res) => {
  const { action } = req.body;
  const comment = String(req.body.comment || '').trim();
  const upd = await ProgressUpdate.findOne({ _id: req.params.uid, project: req.params.id });
  if (!upd) return fail(res, 404, 'Progress update not found.');
  const pkg = await Package.findById(req.params.id);
  const role = isAdmin(req) ? 'admin' : req.projectRole;
  const perms = req.permissions || [];
  // Outside the PM and supervisor seats, a role that was given verify/approve can use it, but not on its own work
  const extra = leadsProject(req.user, req.projectRole) && String(upd.author) !== String(req.user._id);
  const isPm = role === 'admin' || ((role === 'pm' || extra) && perms.includes('progress.approve'));
  const isSupervisor = (role === 'supervisor' || (extra && role !== 'pm' && role !== 'admin')) && perms.includes('progress.verify');
  const needsComment = ['send_back', 'reject'].includes(action);
  if (needsComment && !comment) return fail(res, 400, 'Add a comment so the author knows what to change.');
  const from = upd.status;

  if (action === 'verify' || (action === 'send_back' && upd.status === 'submitted' && isSupervisor)) {
    if (!isSupervisor && !(isPm && action === 'verify')) return fail(res, 403, 'Only the project supervisor can verify progress.');
    if (upd.status !== 'submitted') return fail(res, 409, 'Only submitted progress can be verified.');
    if (action === 'verify') {
      Object.assign(upd, { status: 'verified', verifiedBy: req.user._id, verifiedAt: new Date(), verifyComment: comment || undefined });
    } else {
      Object.assign(upd, { status: 'changes_requested', verifiedBy: req.user._id, verifiedAt: new Date(), verifyComment: comment });
    }
  } else if (['approve', 'send_back', 'reject'].includes(action)) {
    if (!isPm) return fail(res, 403, 'Only the project manager or an admin can approve progress.');
    const ready = upd.status === 'verified' || (upd.status === 'submitted' && (!hasActiveSupervisor(pkg) || role === 'admin'));
    if (!ready) {
      return fail(res, 409, upd.status === 'submitted' ? 'Waiting for the supervisor to verify this update first.' : 'This update has already been reviewed.');
    }
    const status = { approve: 'approved', send_back: 'changes_requested', reject: 'rejected' }[action];
    Object.assign(upd, { status, reviewedBy: req.user._id, reviewedAt: new Date(), reviewComment: comment || undefined });

    if (action === 'approve') {
      // Publish to the client: their project page shows progress, notes and recent updates
      pkg.progress = upd.progress;
      pkg.progressNotes.push({ note: upd.summary, updatedBy: upd.author, updatedAt: new Date() });
      pkg.recentUpdates = [upd.summary.slice(0, 160), ...(pkg.recentUpdates || [])].slice(0, 5);
      if (['pending', 'active'].includes(pkg.status)) pkg.status = 'in-progress';
      await pkg.save();
      const client = await User.findById(pkg.userId);
      if (client) sendEmail({ email: client.email, ...emailTmpl.packageUpdated(client, pkg, upd.summary) }).catch(() => {});
    }
  } else {
    return fail(res, 400, 'Unknown review action.');
  }

  upd.history.push({ action: upd.status === 'verified' ? 'verified' : upd.status === 'approved' ? 'approved' : upd.status === 'rejected' ? 'rejected' : 'sent_back', by: req.user._id, role, comment: comment || undefined });
  await upd.save();
  await audit(req, { projectId: upd.project, entity: { type: 'progress_update', id: String(upd._id) }, action: `progress.${upd.status}`,
    fromState: from, toState: upd.status, comment: comment || undefined, meta: { progress: upd.progress } });
  res.json({ success: true, update: await populate(ProgressUpdate.findById(upd._id)) });
};

// GET /api/packages/admin/:id/progress-updates/:uid/files/:fid
exports.file = async (req, res) => {
  const upd = await ProgressUpdate.findOne({ _id: req.params.uid, project: req.params.id });
  const att = upd?.attachments.id(req.params.fid);
  if (!att) return fail(res, 404, 'File not found');
  sendAttachment(res, att, req.query.inline === '1');
};
