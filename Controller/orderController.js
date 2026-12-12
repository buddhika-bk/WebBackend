const Order = require('../models/Order');
const User = require('../models/User');
const sendEmail = require('../utils/sendEmail');
const { catalog, priceFor, TRIAL_DAYS } = require('../utils/productCatalog');

const OPEN_STATUSES = ['trial-requested', 'trial', 'active'];
const DAY = 86400000;
const tryPrice = (...a) => { try { return priceFor(...a); } catch (e) { return { error: e.message }; } };

const clean = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
const toInt = (v) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const lkr = (n) => `LKR ${Number(n).toLocaleString('en-LK')}`;
const escapeHtml = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Emails are optional: ORDER_EMAILS=false turns them off (useful for local testing).
const emailsOn = () => process.env.ORDER_EMAILS !== 'false';
const adminInbox = () => process.env.ORDER_NOTIFY_EMAIL || process.env.FROM_EMAIL || process.env.SMTP_EMAIL;

function notify(to, subject, lines) {
  if (!emailsOn() || !to) return;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1e293b;line-height:1.6">${lines
    .map((l) => `<p style="margin:0 0 10px">${l}</p>`)
    .join('')}<p style="color:#64748b;font-size:12px">WebPoint.lk</p></div>`;
  // never block or fail the request because of email
  sendEmail({ email: to, subject, html }).catch(() => {});
}

// ── Public ────────────────────────────────────────────

// GET /api/orders/catalog
exports.getCatalog = (req, res) => {
  res.json({ success: true, trialDays: TRIAL_DAYS, products: catalog });
};

// ── Customer ──────────────────────────────────────────

// POST /api/orders
exports.createOrder = async (req, res) => {
  try {
    const { product: productKey, plan: planName, billingCycle = 'monthly', contact = {}, business = {}, notes } = req.body;

    let priced;
    try {
      priced = priceFor(productKey, planName, billingCycle);
    } catch (e) {
      return res.status(400).json({ success: false, message: e.message });
    }

    const contactName = clean(contact.name, 120);
    const contactPhone = clean(contact.phone, 40);
    const companyName = clean(business.companyName, 160);
    if (!contactName || !contactPhone || !companyName) {
      return res.status(400).json({
        success: false,
        message: 'Please provide your name, phone number and business name.',
      });
    }

    const existing = await Order.findOne({ user: req.user._id, 'product.key': productKey, status: { $in: OPEN_STATUSES } });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: `You already have an open ${priced.product.name} order (${existing.orderNo}). Check it in your dashboard.`,
        orderId: existing._id,
      });
    }

    const order = await Order.create({
      user: req.user._id,
      product: { key: priced.product.key, name: priced.product.name },
      plan: { name: priced.plan.name, billingCycle, amount: priced.amount },
      contact: { name: contactName, email: req.user.email, phone: contactPhone },
      business: {
        companyName,
        industry: clean(business.industry, 80),
        registrationNumber: clean(business.registrationNumber, 60),
        businessPhone: clean(business.businessPhone, 40),
        website: clean(business.website, 200),
        outlets: toInt(business.outlets) || 1,
        staffCount: toInt(business.staffCount),
        address: {
          street: clean(business.address?.street, 200),
          city: clean(business.address?.city, 80),
          country: clean(business.address?.country, 80) || 'Sri Lanka',
        },
      },
      notes: clean(notes, 1000),
      trial: { days: TRIAL_DAYS },
      history: [{ status: 'trial-requested', note: 'Order placed by customer', by: req.user._id }],
    });

    // Keep the customer's profile up to date with the business details they just gave us.
    const user = await User.findById(req.user._id);
    if (user) {
      const bd = user.businessDetails || {};
      user.businessDetails = {
        ...(bd.toObject ? bd.toObject() : bd),
        companyName: bd.companyName || companyName,
        contactPerson: bd.contactPerson || contactName,
        businessPhone: bd.businessPhone || order.business.businessPhone || contactPhone,
        industry: bd.industry || order.business.industry,
        companyRegistrationNumber: bd.companyRegistrationNumber || order.business.registrationNumber,
        website: bd.website || order.business.website,
        numberOfEmployees: bd.numberOfEmployees || order.business.staffCount,
        businessAddress: {
          ...(bd.businessAddress?.toObject ? bd.businessAddress.toObject() : bd.businessAddress || {}),
          street: bd.businessAddress?.street || order.business.address.street,
          city: bd.businessAddress?.city || order.business.address.city,
          country: bd.businessAddress?.country || order.business.address.country,
        },
      };
      await user.save();
    }

    const summary = `${escapeHtml(order.product.name)} — ${escapeHtml(order.plan.name)} (${lkr(order.plan.amount)} / ${order.plan.billingCycle === 'annual' ? 'year' : 'month'})`;
    notify(adminInbox(), `New ${order.product.name} trial request · ${order.orderNo}`, [
      `<b>New order ${order.orderNo}</b>`,
      summary,
      `Business: <b>${escapeHtml(companyName)}</b>${order.business.industry ? ` · ${escapeHtml(order.business.industry)}` : ''}`,
      `Contact: ${escapeHtml(contactName)} · ${escapeHtml(contactPhone)} · ${escapeHtml(req.user.email)}`,
      'Open the admin dashboard → Orders to start the 14-day trial.',
    ]);
    notify(req.user.email, `We received your ${order.product.name} order · ${order.orderNo}`, [
      `Hi ${escapeHtml(contactName)},`,
      `Thanks for choosing ${escapeHtml(order.product.name)}! We received your order <b>${order.orderNo}</b> for ${summary}.`,
      `Our team will set up your <b>${TRIAL_DAYS}-day free trial</b> and send your access details shortly. You can follow the status in your WebPoint dashboard.`,
    ]);

    res.status(201).json({ success: true, order });
  } catch (error) {
    console.error('createOrder:', error);
    res.status(500).json({ success: false, message: 'Could not place your order. Please try again.' });
  }
};

// GET /api/orders/my
exports.getMyOrders = async (req, res) => {
  try {
    const orders = await Order.find({ user: req.user._id }).select('-adminNotes -history.by').sort({ createdAt: -1 });
    res.json({ success: true, orders });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Could not load your orders.' });
  }
};

// POST /api/orders/:id/change-plan  { plan, billingCycle } | { cancel: true }
// During a trial the switch is instant (nothing is billed yet); on a paid subscription it is
// stored as a request that WebPoint applies from the admin dashboard.
exports.changePlan = async (req, res) => {
  try {
    const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (!OPEN_STATUSES.includes(order.status)) {
      return res.status(400).json({ success: false, message: 'This order is closed. Please place a new order.' });
    }

    if (req.body.cancel) {
      if (!order.pendingChange?.planName) return res.status(400).json({ success: false, message: 'There is no pending change.' });
      order.history.push({ status: order.status, note: `Plan change to ${order.pendingChange.planName} withdrawn by customer`, by: req.user._id });
      order.pendingChange = undefined;
      await order.save();
      return res.json({ success: true, order });
    }

    const billingCycle = req.body.billingCycle === 'annual' ? 'annual' : 'monthly';
    const priced = tryPrice(order.product.key, clean(req.body.plan, 60), billingCycle);
    if (priced.error) return res.status(400).json({ success: false, message: priced.error });
    const { plan, amount } = priced;
    if (plan.name === order.plan.name && billingCycle === order.plan.billingCycle) {
      return res.status(400).json({ success: false, message: 'You are already on this plan.' });
    }
    const from = `${order.plan.name} (${order.plan.billingCycle})`;
    const to = `${plan.name} (${billingCycle})`;

    if (order.status === 'active') {
      order.pendingChange = { planName: plan.name, billingCycle, amount, requestedAt: new Date() };
      order.history.push({ status: 'active', note: `Customer requested plan change: ${from} → ${to}`, by: req.user._id });
    } else {
      order.plan = { ...order.plan.toObject?.() ?? order.plan, name: plan.name, billingCycle, amount };
      order.pendingChange = undefined;
      order.history.push({ status: order.status, note: `Plan changed during trial: ${from} → ${to}`, by: req.user._id });
    }
    await order.save();

    notify(adminInbox(), `Plan change ${order.status === 'active' ? 'request' : ''} — ${order.orderNo}`.replace('  ', ' '), [
      `<b>${escapeHtml(order.business?.companyName || order.contact.name)}</b> (${escapeHtml(order.contact.email)})`,
      `${escapeHtml(order.product.name)}: ${escapeHtml(from)} → <b>${escapeHtml(to)}</b> · ${lkr(amount)}`,
      order.status === 'active' ? 'Open the admin dashboard → Orders & Trials to apply it.' : 'Applied automatically (order is in trial).',
    ]);

    res.json({ success: true, order, applied: order.status !== 'active' });
  } catch (error) {
    console.error('changePlan:', error);
    res.status(500).json({ success: false, message: 'Could not change the plan.' });
  }
};

// ── Admin ─────────────────────────────────────────────

// GET /api/orders/admin?status=&product=&search=
exports.adminList = async (req, res) => {
  try {
    const { status, product, search } = req.query;
    const q = {};
    const now = new Date();
    if (status === 'trial-expired') Object.assign(q, { status: 'trial', 'trial.endsAt': { $lt: now } });
    else if (status === 'trial') Object.assign(q, { status: 'trial', 'trial.endsAt': { $gte: now } });
    else if (status) q.status = status;
    if (product) q['product.key'] = product;
    if (search) {
      const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      q.$or = [{ orderNo: rx }, { 'business.companyName': rx }, { 'contact.name': rx }, { 'contact.email': rx }, { 'contact.phone': rx }];
    }
    const orders = await Order.find(q).populate('user', 'email userType isActive').sort({ createdAt: -1 }).limit(500);
    res.json({ success: true, orders });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Could not load orders.' });
  }
};

// GET /api/orders/admin/stats
exports.adminStats = async (req, res) => {
  try {
    const now = new Date();
    const soon = new Date(now.getTime() + 3 * DAY);
    const [total, requested, activeTrials, expiringSoon, expired, active, cancelled, byProduct] = await Promise.all([
      Order.countDocuments(),
      Order.countDocuments({ status: 'trial-requested' }),
      Order.countDocuments({ status: 'trial', 'trial.endsAt': { $gte: now } }),
      Order.countDocuments({ status: 'trial', 'trial.endsAt': { $gte: now, $lte: soon } }),
      Order.countDocuments({ status: 'trial', 'trial.endsAt': { $lt: now } }),
      Order.countDocuments({ status: 'active' }),
      Order.countDocuments({ status: 'cancelled' }),
      Order.aggregate([{ $group: { _id: '$product.name', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    ]);
    res.json({
      success: true,
      stats: { total, requested, activeTrials, expiringSoon, expired, active, cancelled, byProduct },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Could not load order stats.' });
  }
};

// PATCH /api/orders/admin/:id  { action, ...payload }
// actions: start-trial | extend-trial | activate | cancel | reopen | note
exports.adminUpdate = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });

    const { action } = req.body;
    const by = req.user._id;
    const now = new Date();
    let emailLines = null;
    let subject = '';

    const setAccess = () => {
      const url = clean(req.body.accessUrl, 300);
      const username = clean(req.body.accessUsername, 120);
      const note = clean(req.body.accessNote, 1000);
      if (url !== undefined) order.access.url = url;
      if (username !== undefined) order.access.username = username;
      if (note !== undefined) order.access.note = note;
    };

    switch (action) {
      case 'start-trial': {
        if (!['trial-requested', 'cancelled'].includes(order.status)) {
          return res.status(400).json({ success: false, message: 'A trial can only be started for a new or reopened order.' });
        }
        const days = Math.min(toInt(req.body.days) || TRIAL_DAYS, 90);
        order.status = 'trial';
        order.trial = { days, startedAt: now, endsAt: new Date(now.getTime() + days * DAY) };
        setAccess();
        order.history.push({ status: 'trial', note: `${days}-day trial started`, by });
        subject = `Your ${order.product.name} free trial has started · ${order.orderNo}`;
        emailLines = [
          `Hi ${escapeHtml(order.contact.name)},`,
          `Your <b>${days}-day free trial</b> of ${escapeHtml(order.product.name)} (${escapeHtml(order.plan.name)}) is ready. It runs until <b>${order.trial.endsAt.toDateString()}</b>.`,
          order.access.url ? `Sign in at: <a href="${escapeHtml(order.access.url)}">${escapeHtml(order.access.url)}</a>` : '',
          order.access.username ? `Username: <b>${escapeHtml(order.access.username)}</b>` : '',
          order.access.note ? escapeHtml(order.access.note) : '',
          'You can also see these details in your WebPoint dashboard.',
        ].filter(Boolean);
        break;
      }
      case 'extend-trial': {
        if (order.status !== 'trial') return res.status(400).json({ success: false, message: 'Only trials can be extended.' });
        const days = Math.min(toInt(req.body.days) || 7, 60);
        const from = order.trial.endsAt && order.trial.endsAt > now ? order.trial.endsAt : now;
        order.trial.endsAt = new Date(from.getTime() + days * DAY);
        order.trial.days = (order.trial.days || TRIAL_DAYS) + days;
        order.markModified('trial');
        order.history.push({ status: 'trial', note: `Trial extended by ${days} days`, by });
        subject = `Your ${order.product.name} trial was extended`;
        emailLines = [
          `Hi ${escapeHtml(order.contact.name)},`,
          `Good news — your ${escapeHtml(order.product.name)} trial now runs until <b>${order.trial.endsAt.toDateString()}</b>.`,
        ];
        break;
      }
      case 'activate': {
        if (!['trial', 'trial-requested'].includes(order.status)) {
          return res.status(400).json({ success: false, message: 'Only new orders or trials can be activated.' });
        }
        order.status = 'active';
        order.activatedAt = now;
        setAccess();
        order.history.push({ status: 'active', note: clean(req.body.note, 300) || 'Subscription activated (payment received)', by });
        subject = `Your ${order.product.name} subscription is active`;
        emailLines = [
          `Hi ${escapeHtml(order.contact.name)},`,
          `Thank you! Your ${escapeHtml(order.product.name)} ${escapeHtml(order.plan.name)} subscription is now active.`,
        ];
        break;
      }
      case 'cancel': {
        if (order.status === 'cancelled') return res.status(400).json({ success: false, message: 'This order is already cancelled.' });
        order.status = 'cancelled';
        order.cancelledAt = now;
        order.cancelReason = clean(req.body.reason, 500);
        order.history.push({ status: 'cancelled', note: order.cancelReason || 'Cancelled by admin', by });
        break;
      }
      case 'reopen': {
        if (order.status !== 'cancelled') return res.status(400).json({ success: false, message: 'Only cancelled orders can be reopened.' });
        order.status = 'trial-requested';
        order.cancelledAt = undefined;
        order.cancelReason = undefined;
        order.history.push({ status: 'trial-requested', note: 'Order reopened', by });
        break;
      }
      case 'apply-change': {
        const pc = order.pendingChange;
        if (!pc?.planName) return res.status(400).json({ success: false, message: 'There is no pending plan change.' });
        const priced = tryPrice(order.product.key, pc.planName, pc.billingCycle);
        if (priced.error) return res.status(400).json({ success: false, message: priced.error });
        const from = `${order.plan.name} (${order.plan.billingCycle})`;
        order.plan = { ...order.plan.toObject?.() ?? order.plan, name: priced.plan.name, billingCycle: pc.billingCycle, amount: priced.amount };
        order.pendingChange = undefined;
        order.history.push({ status: order.status, note: `Plan changed: ${from} → ${priced.plan.name} (${pc.billingCycle})`, by });
        subject = `Your ${order.product.name} plan has been updated`;
        emailLines = [
          `Hi ${escapeHtml(order.contact.name)},`,
          `Your ${escapeHtml(order.product.name)} subscription is now on the <b>${escapeHtml(priced.plan.name)}</b> plan (${lkr(priced.amount)} / ${pc.billingCycle === 'annual' ? 'year' : 'month'}).`,
        ];
        break;
      }
      case 'reject-change': {
        if (!order.pendingChange?.planName) return res.status(400).json({ success: false, message: 'There is no pending plan change.' });
        order.history.push({ status: order.status, note: `Plan change to ${order.pendingChange.planName} declined${clean(req.body.reason, 300) ? `: ${clean(req.body.reason, 300)}` : ''}`, by });
        order.pendingChange = undefined;
        break;
      }
      case 'note': {
        order.adminNotes = clean(req.body.adminNotes, 2000) || '';
        setAccess();
        break;
      }
      default:
        return res.status(400).json({ success: false, message: 'Unknown action.' });
    }

    await order.save();
    if (emailLines && req.body.notifyCustomer !== false) notify(order.contact.email, subject, emailLines);

    const fresh = await Order.findById(order._id).populate('user', 'email userType isActive');
    res.json({ success: true, order: fresh });
  } catch (error) {
    console.error('adminUpdate:', error);
    res.status(500).json({ success: false, message: 'Could not update the order.' });
  }
};
