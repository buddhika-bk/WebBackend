// Project invoices paid by bank transfer:
//   project manager sends an invoice → client transfers and sends the reference and/or slip
//   → project manager confirms the money arrived, or sends it back with a reason.
const crypto = require('crypto');
const Package = require('../models/Package');
const User = require('../models/User');
const sendEmail = require('../utils/sendEmail');
const emailTmpl = require('../utils/emailTemplates');
const { audit } = require('../utils/audit');
const { toAttachment, sendAttachment, removeFiles } = require('../utils/privateUploads');
const { statusOf } = require('../utils/invoiceView');
const { redact, clientView } = require('./packageController');

const FOLDER = 'payment-slips';
const SLIP_TYPES = /\.(png|jpe?g|webp|pdf)$/i;
const bad = (res, message, code = 400) => res.status(code).json({ success: false, message });
const isId = (v) => /^[a-f\d]{24}$/i.test(String(v || ''));
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const mail = (to, tmpl) => to && sendEmail({ email: to, ...tmpl }).catch(() => {});

// Change one invoice only while it is still in one of the given states, so two people
// (or a double click) can never act on the same invoice twice.
const changeInvoice = (filter, invoiceId, states, update) => Package.findOneAndUpdate(
  { ...filter, invoices: { $elemMatch: { _id: invoiceId, status: { $in: states } } } }, update, { new: true, runValidators: true });

// ── Client ────────────────────────────────────────────
// POST /api/packages/my/:id/pay-ref  (multipart: invoiceId, transactionId, paidOn, note, files[0])
exports.submitPayment = async (req, res) => {
  const files = req.files || [];
  const stored = files.map(toAttachment(FOLDER));
  const fail = (message, code) => { removeFiles(stored); return bad(res, message, code); };

  const { invoiceId } = req.body;
  if (!isId(req.params.id) || !isId(invoiceId)) return fail('Invoice not found', 404);
  const reference = text(req.body.transactionId, 80);
  const note = text(req.body.note, 500);
  if (files.length > 1) return fail('Attach one payment slip.');
  if (files[0] && !SLIP_TYPES.test(files[0].originalname)) return fail('The slip must be a photo (PNG, JPG, WEBP) or a PDF.');
  if (!reference && !files.length) return fail('Enter the transfer reference or attach the payment slip.');
  const paidOn = req.body.paidOn ? new Date(req.body.paidOn) : new Date();
  if (Number.isNaN(paidOn.getTime()) || paidOn > new Date(Date.now() + 864e5)) return fail('Choose a valid transfer date.');

  const pkg = await Package.findOne({ _id: req.params.id, userId: req.user._id });
  const inv = pkg?.invoices.id(invoiceId);
  if (!inv) return fail('Invoice not found', 404);
  const now = statusOf(inv);
  if (now === 'paid') return fail('This invoice is already paid.', 409);
  if (now === 'submitted') return fail('We already have your payment details and are checking them.', 409);

  const oldSlip = inv.slip?.stored ? [inv.slip.toObject?.() || inv.slip] : [];
  const set = { status: 'submitted', transactionId: reference, paidOn, payNote: note, submittedAt: new Date(), paymentMethod: 'bank_transfer' };
  const unset = { rejectedAt: 1, rejectReason: 1 };
  if (stored[0]) set.slip = stored[0]; else unset.slip = 1;
  const p = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`invoices.$.${k}`, v]));
  const saved = await changeInvoice({ _id: pkg._id, userId: req.user._id }, invoiceId, ['pending', 'overdue'], { $set: p(set), $unset: p(unset) });
  if (!saved) return fail('This invoice was just updated. Please refresh.', 409);
  removeFiles(oldSlip);

  await audit(req, { projectId: pkg._id, entity: { type: 'invoice', id: String(inv._id) }, action: 'invoice.payment_reference_submitted',
    fromState: now, toState: 'submitted', meta: { invoiceNo: inv.invoiceNo, amount: inv.amount, transactionId: reference || undefined, slip: !!stored[0] } });

  // Tell the project manager(s); with none assigned, the admin
  const pmIds = pkg.members.filter((m) => m.active && m.role === 'pm').map((m) => m.user);
  let to = await User.find({ _id: { $in: pmIds }, isActive: true }).select('email').lean();
  if (!to.length) to = await User.find({ userType: 'admin', isActive: true }).select('email').limit(1).lean();
  to.forEach((u) => mail(u.email, emailTmpl.paymentSubmitted(req.user, saved.invoices.id(invoiceId), pkg)));

  res.json({ success: true, message: 'Payment details sent. We will check the transfer and confirm.', package: clientView(saved) });
};

// ── Project manager / admin ───────────────────────────
// POST /api/packages/admin/:id/invoice
exports.create = async (req, res) => {
  const description = text(req.body.description, 300);
  const amount = Math.round(Number(req.body.amount) * 100) / 100;
  if (!description) return bad(res, 'Describe what this invoice is for.');
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) return bad(res, 'Enter an amount greater than zero.');
  const dueDate = req.body.dueDate ? new Date(req.body.dueDate) : undefined;
  if (dueDate && Number.isNaN(dueDate.getTime())) return bad(res, 'Choose a valid due date.');

  const pkg = await Package.findById(req.params.id);
  if (!pkg) return bad(res, 'Project not found', 404);
  const invoiceNo = `INV-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  pkg.invoices.push({ description, amount, dueDate, invoiceNo, status: 'pending' });
  await pkg.save();
  const added = pkg.invoices[pkg.invoices.length - 1];
  await audit(req, { projectId: pkg._id, entity: { type: 'invoice', id: String(added._id) }, action: 'invoice.created', toState: 'pending', meta: { invoiceNo, amount } });

  const user = await User.findById(pkg.userId);
  if (user) mail(user.email, emailTmpl.invoiceCreated(user, added, pkg));
  res.json({ success: true, package: redact(req, pkg) });
};

// Shared by confirm and reject
const review = async (req, res, { states, set, unset, action, toState, comment, email }) => {
  const { invoiceId } = req.body;
  if (!isId(invoiceId)) return bad(res, 'Invoice not found', 404);
  const before = await Package.findById(req.params.id);
  const inv = before?.invoices.id(invoiceId);
  if (!inv) return bad(res, 'Invoice not found', 404);
  const from = statusOf(inv);
  if (!states.includes(from)) return bad(res, from === 'paid' ? 'This invoice is already paid.' : 'The client has not sent payment details for this invoice yet.', 409);

  const p = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`invoices.$.${k}`, v]));
  const saved = await changeInvoice({ _id: before._id }, invoiceId, [inv.status], { $set: p(set), ...(unset ? { $unset: p(unset) } : {}) });
  if (!saved) return bad(res, 'This invoice was just updated. Please refresh.', 409);
  const now = saved.invoices.id(invoiceId);
  await audit(req, { projectId: saved._id, entity: { type: 'invoice', id: String(now._id) }, action, fromState: from, toState, comment,
    meta: { invoiceNo: now.invoiceNo, amount: now.amount, transactionId: now.transactionId } });

  const user = await User.findById(saved.userId);
  if (user) mail(user.email, email(user, now, saved));
  res.json({ success: true, package: redact(req, saved) });
};

// POST /api/packages/admin/:id/pay-confirm  { invoiceId }
exports.confirm = (req, res) => review(req, res, {
  states: ['pending', 'overdue', 'submitted'], toState: 'paid', action: 'invoice.payment_confirmed',
  set: { status: 'paid', paidDate: new Date(), confirmedBy: req.user._id }, unset: { rejectedAt: 1, rejectReason: 1 }, email: emailTmpl.paymentConfirmed,
});

// POST /api/packages/admin/:id/pay-reject  { invoiceId, reason }
exports.reject = (req, res) => {
  const reason = text(req.body.reason, 300);
  if (!reason) return bad(res, 'Tell the client what is wrong with the payment.');
  return review(req, res, {
    states: ['submitted'], toState: 'pending', action: 'invoice.payment_rejected', comment: reason,
    set: { status: 'pending', rejectedAt: new Date(), rejectReason: reason }, email: emailTmpl.paymentRejected,
  });
};

// ── Payment slip (client: own project; team: after the project checks on the route) ──
const slipFrom = async (filter, req, res) => {
  if (!isId(req.params.id) || !isId(req.params.invoiceId)) return bad(res, 'File not found', 404);
  const pkg = await Package.findOne({ _id: req.params.id, ...filter }).select('invoices').lean();
  const inv = pkg?.invoices?.find((i) => String(i._id) === req.params.invoiceId);
  if (!inv?.slip?.stored) return bad(res, 'File not found', 404);
  return sendAttachment(res, inv.slip, true);
};
exports.mySlip = (req, res) => slipFrom({ userId: req.user._id }, req, res);
exports.teamSlip = (req, res) => slipFrom({}, req, res);
