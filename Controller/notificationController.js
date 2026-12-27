// Client notification feed, built from the account's real activity (projects, invoices,
// agreements, orders and support chat). Read state is one "seen up to" timestamp per user.
const Package = require('../models/Package');
const Order = require('../models/Order');
const ServiceOrder = require('../models/ServiceOrder');
const Conversation = require('../models/Conversation');
const User = require('../models/User');
const { dueFor } = require('./privateMoneyController');
const { statusOf, DUE_DAY_END } = require('../utils/invoiceView');

const money = (n, c = 'LKR') => `${c} ${Number(n || 0).toLocaleString('en-US')}`;
const ORDER_TEXT = {
  'trial-requested': ['Trial requested', 'We received your request and will set it up soon.'],
  trial: ['Free trial started', 'Your trial is live — sign in details are in Systems & Trials.'],
  active: ['System activated', 'Your plan is active.'],
  'renewal-due': ['Renewal due', 'Your plan is due for renewal.'],
  cancelled: ['Order cancelled', null],
  expired: ['Trial or plan ended', null],
  'change-requested': ['Plan change requested', null],
};

// When a project was last reported on (better than updatedAt, which changes on any edit)
const lastNote = (p) => (p.progressNotes || []).reduce((m, n) => (n.updatedAt && (!m || n.updatedAt > m) ? n.updatedAt : m), null);

const buildFeed = async (userId) => {
  const [pkgs, orders, conv, sorders] = await Promise.all([
    Package.find({ userId }).select('title progressNotes invoices agreements holdInfo status progress createdAt updatedAt').lean(),
    Order.find({ user: userId }).select('orderNo product plan history').lean(),
    Conversation.findOne({ userId }).select('unreadByUser lastMessage updatedAt').lean(),
    ServiceOrder.find({ user: userId }).select('orderNo service plan history').lean(),
  ]);
  const items = [];
  const add = (o) => o.at && items.push({ ...o, at: new Date(o.at) });

  for (const p of pkgs) {
    add({ id: `p-new-${p._id}`, type: 'project', title: 'New project started', body: p.title, at: p.createdAt, tab: 'my-packages', ref: String(p._id) });
    (p.progressNotes || []).forEach((n, i) => add({ id: `p-note-${p._id}-${i}`, type: 'progress', title: `Progress update · ${p.title}`, body: n.note, at: n.updatedAt, tab: 'progress', ref: String(p._id) }));
    (p.invoices || []).forEach((inv) => {
      add({ id: `inv-${inv._id}`, type: 'invoice', title: `New invoice ${inv.invoiceNo}`, body: `${money(inv.amount)} for ${p.title}${inv.dueDate ? ` · due ${new Date(inv.dueDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}`, at: inv.createdAt, tab: 'payment', ref: String(p._id) });
      if (inv.status === 'paid') add({ id: `inv-paid-${inv._id}`, type: 'payment', title: 'Payment confirmed', body: `${inv.invoiceNo} · ${money(inv.amount)}`, at: inv.paidDate || inv.updatedAt, tab: 'payment', ref: String(p._id) });
      if (inv.rejectedAt) add({ id: `inv-rj-${inv._id}-${new Date(inv.rejectedAt).getTime()}`, type: 'alert', action: true, title: 'Payment needs your attention', body: `${inv.invoiceNo} · ${inv.rejectReason || 'We could not match your transfer.'}`, at: inv.rejectedAt, tab: 'payment', ref: String(p._id) });
      if (statusOf(inv) === 'overdue') add({ id: `inv-od-${inv._id}`, type: 'alert', title: 'Invoice overdue', body: `${inv.invoiceNo} · ${money(inv.amount)}`, at: inv.dueDate ? new Date(new Date(inv.dueDate).getTime() + DUE_DAY_END) : inv.updatedAt, tab: 'payment', ref: String(p._id) });
    });
    (p.agreements || []).forEach((ag) => {
      add({ id: `ag-${ag._id}`, type: 'agreement', title: 'Agreement ready to sign', body: `${ag.title} · ${p.title}`, at: ag.createdAt, tab: 'agreement', ref: String(p._id), action: ag.status === 'pending' });
      if (ag.status === 'confirmed') add({ id: `ag-ok-${ag._id}`, type: 'agreement', title: 'Agreement signed', body: ag.title, at: ag.signedAt || ag.confirmedAt || ag.updatedAt, tab: 'agreement', ref: String(p._id) });
    });
    if (p.holdInfo?.isOnHold) add({ id: `hold-${p._id}-${new Date(p.holdInfo.holdDate || p.updatedAt).getTime()}`, type: 'alert', title: 'Project on hold', body: `${p.title}${p.holdInfo.reason ? ` — ${p.holdInfo.reason}` : ''}`, at: p.holdInfo.holdDate || p.updatedAt, tab: 'hold-working', ref: String(p._id) });
    if (p.status === 'completed') add({ id: `done-${p._id}`, type: 'project', title: 'Project completed 🎉', body: p.title, at: lastNote(p) || p.updatedAt, tab: 'my-packages', ref: String(p._id) });
  }
  for (const o of orders) {
    (o.history || []).forEach((h, i) => {
      const [title, body] = ORDER_TEXT[h.status] || [`Order ${h.status}`, null];
      add({ id: `o-${o._id}-${i}`, type: 'order', title: `${title} · ${o.product?.name || 'System'}`, body: h.note || body || o.orderNo, at: h.at, tab: 'orders', ref: String(o._id) });
    });
  }
  const SO_TEXT = {"new": "Order received", "contacted": "Our agent contacted you", "confirmed": "Order confirmed", "in-progress": "Work started", "completed": "Order completed 🎉", "cancelled": "Order cancelled"};
  for (const o of sorders) {
    (o.history || []).forEach((h, i) => add({ id: `so-${o._id}-${i}`, type: h.status === 'cancelled' ? 'alert' : 'order', title: `${SO_TEXT[h.status] || 'Order updated'} · ${o.service.name}`, body: `${o.plan.name} · ${o.orderNo}`, at: h.at, tab: 'service-packages', ref: String(o._id) }));
  }
  // Cashvero: the person's own bills that are due today or late (nothing while a PIN is on)
  (await dueFor(userId).catch(() => [])).forEach((s) => add({ id: `due-${s._id}-${s.due}`, type: 'alert', action: true, title: `${s.type === 'in' ? 'Money expected' : 'Payment due'}: ${s.title}`, body: `${money(s.amount)}. Only you can see this.`, at: `${s.due}T00:00:00+05:30`, tab: 'my-money' }));
  if (conv?.unreadByUser > 0) {
    add({ id: `chat-${new Date(conv.lastMessage?.createdAt || conv.updatedAt).getTime()}`, type: 'message', title: `${conv.unreadByUser} new message${conv.unreadByUser > 1 ? 's' : ''} from WebPoint`, body: conv.lastMessage?.content || 'Open Messages to read and reply.', at: conv.lastMessage?.createdAt || conv.updatedAt, tab: 'messages' });
  }
  return items.filter((x) => x.at <= new Date(Date.now() + 60000)).sort((a, b) => b.at - a.at).slice(0, 100);
};

// GET /api/notifications  → { items, unread, readAt }
exports.list = async (req, res) => {
  try {
    const items = await buildFeed(req.user._id);
    const readAt = req.user.notificationsReadAt || new Date(0);
    const out = items.map((i) => ({ ...i, unread: i.at > readAt }));
    res.json({ success: true, items: out, unread: out.filter((i) => i.unread).length, readAt });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: 'Could not load notifications' });
  }
};

// POST /api/notifications/read-all
exports.readAll = async (req, res) => {
  const now = new Date();
  await User.updateOne({ _id: req.user._id }, { $set: { notificationsReadAt: now } });
  res.json({ success: true, readAt: now });
};
