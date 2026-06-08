const Package   = require('../models/Package');
const User      = require('../models/User');
const sendEmail = require('../utils/sendEmail');
const emailTmpl = require('../utils/emailTemplates');
const multer    = require('multer');
const path      = require('path');
const fs        = require('fs');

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
exports.getMyPackages = async (req, res) => {
  try {
    const packages = await Package.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json({ success: true, packages });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── USER: get single package ──────────────────────────
exports.getMyPackage = async (req, res) => {
  try {
    const pkg = await Package.findOne({ _id: req.params.id, userId: req.user._id });
    if (!pkg) return res.status(404).json({ success: false, message: 'Package not found' });
    res.json({ success: true, package: pkg });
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

    res.json({ success: true, message: action === 'reject' ? 'Agreement rejected' : 'Agreement signed', package: pkg });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── USER: submit payment reference ───────────────────
exports.submitPaymentRef = async (req, res) => {
  try {
    const { invoiceId, transactionId } = req.body;
    const pkg = await Package.findOne({ _id: req.params.id, userId: req.user._id });
    if (!pkg) return res.status(404).json({ success: false, message: 'Package not found' });

    const inv = pkg.invoices.id(invoiceId);
    if (!inv) return res.status(404).json({ success: false, message: 'Invoice not found' });

    inv.transactionId = transactionId;
    inv.paymentMethod = 'bank_transfer';
    await pkg.save();

    res.json({ success: true, message: 'Payment reference submitted. Admin will verify and confirm.', package: pkg });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: get all packages ───────────────────────────
exports.adminGetAll = async (req, res) => {
  try {
    const filter = {};
    if (req.query.userId)   filter.userId   = req.query.userId;
    if (req.query.status)   filter.status   = req.query.status;
    if (req.query.category) filter.category = req.query.category;

    const packages = await Package.find(filter)
      .populate('userId', 'email userType personalDetails businessDetails')
      .sort({ createdAt: -1 });

    res.json({ success: true, packages });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: get one package ────────────────────────────
exports.adminGetOne = async (req, res) => {
  try {
    const pkg = await Package.findById(req.params.id)
      .populate('userId', 'email userType personalDetails businessDetails');
    if (!pkg) return res.status(404).json({ success: false, message: 'Package not found' });
    res.json({ success: true, package: pkg });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: create package ─────────────────────────────
exports.adminCreate = async (req, res) => {
  try {
    const user = await User.findById(req.body.userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const pkg = await Package.create(req.body);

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
    if (!pkg) return res.status(404).json({ success: false, message: 'Package not found' });

    if (progress !== undefined) pkg.progress = progress;
    if (status)        pkg.status  = status;
    if (tasks)         pkg.tasks   = tasks;
    if (recentUpdates) pkg.recentUpdates = recentUpdates;
    if (note) pkg.progressNotes.push({ note, updatedBy: req.user._id, updatedAt: new Date() });

    await pkg.save();
    await pkg.populate('userId', 'email userType personalDetails businessDetails');

    const user = await User.findById(pkg.userId);
    if (user) {
      const ed = emailTmpl.packageUpdated(user, pkg, note);
      sendEmail({ email: user.email, ...ed }).catch(() => {});
    }

    res.json({ success: true, package: pkg });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: add invoice ────────────────────────────────
exports.adminAddInvoice = async (req, res) => {
  try {
    const pkg = await Package.findById(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Package not found' });

    const invoiceNo = `INV-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
    pkg.invoices.push({ ...req.body, invoiceNo });
    await pkg.save();

    const user = await User.findById(pkg.userId);
    if (user) {
      const inv = pkg.invoices[pkg.invoices.length - 1];
      const ed  = emailTmpl.invoiceCreated(user, inv, pkg);
      sendEmail({ email: user.email, ...ed }).catch(() => {});
    }

    res.json({ success: true, package: pkg });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: confirm payment ────────────────────────────
exports.adminConfirmPayment = async (req, res) => {
  try {
    const { invoiceId } = req.body;
    const pkg = await Package.findById(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Package not found' });

    const inv = pkg.invoices.id(invoiceId);
    if (!inv) return res.status(404).json({ success: false, message: 'Invoice not found' });

    inv.status   = 'paid';
    inv.paidDate = new Date();
    await pkg.save();

    const user = await User.findById(pkg.userId);
    if (user) {
      const ed = emailTmpl.paymentConfirmed(user, inv, pkg);
      sendEmail({ email: user.email, ...ed }).catch(() => {});
    }

    res.json({ success: true, package: pkg });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: add agreement ──────────────────────────────
exports.adminAddAgreement = async (req, res) => {
  try {
    const pkg = await Package.findById(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Package not found' });

    let terms = [];
    try { terms = JSON.parse(req.body.terms || '[]'); } catch { terms = (req.body.terms || '').split('\n').filter(Boolean); }

    const agData = { title: req.body.title, description: req.body.description, terms, status: 'pending' };
    if (req.body.expiryDate) agData.expiryDate = req.body.expiryDate;
    if (req.file) { agData.fileUrl = `/uploads/agreements/${req.file.filename}`; agData.fileName = req.file.originalname; }

    pkg.agreements.push(agData);
    await pkg.save();

    const user = await User.findById(pkg.userId);
    if (user) {
      const ag = pkg.agreements[pkg.agreements.length - 1];
      const ed = emailTmpl.agreementReady(user, ag, pkg);
      sendEmail({ email: user.email, ...ed }).catch(() => {});
    }

    res.json({ success: true, package: pkg });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: update hold ────────────────────────────────
exports.adminUpdateHold = async (req, res) => {
  try {
    const pkg = await Package.findById(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Package not found' });

    pkg.holdInfo = { ...(pkg.holdInfo?.toObject?.() || {}), ...req.body };
    await pkg.save();
    res.json({ success: true, package: pkg });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: delete package ─────────────────────────────
exports.adminDelete = async (req, res) => {
  try {
    const pkg = await Package.findByIdAndDelete(req.params.id);
    if (!pkg) return res.status(404).json({ success: false, message: 'Package not found' });
    res.json({ success: true, message: 'Package deleted' });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};