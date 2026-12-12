const crypto = require('crypto');
const ServiceOrder = require('../models/ServiceOrder');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const sendEmail = require('../utils/sendEmail');
const { planFor } = require('../utils/serviceCatalog');
const { usdToLkr, both } = require('../utils/fx');

const clean = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const usd = (n) => `$${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const lkr = (n) => `LKR ${Math.round(n).toLocaleString('en-US')}`;
const dual = (o) => (o.amounts?.lkr ? `${lkr(o.amounts.lkr)} (≈ ${usd(o.amounts.usd)})` : usd(o.plan.amount));
const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const emailsOn = () => process.env.ORDER_EMAILS !== 'false';
const adminInbox = () => process.env.ORDER_NOTIFY_EMAIL || process.env.FROM_EMAIL || process.env.SMTP_EMAIL;
const notify = (to, subject, lines) => {
  if (!emailsOn() || !to) return;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1e293b;line-height:1.6">${lines.map((l) => `<p style="margin:0 0 10px">${l}</p>`).join('')}<p style="color:#64748b;font-size:12px">WebPoint.lk · 070-7312180 / 071-6646377</p></div>`;
  sendEmail({ email: to, subject, html }).catch(() => {});
};

// Unique, readable numbers: SO-261212-4F7A / INV-261212-4F7A
const newNumbers = async () => {
  const d = new Date();
  const day = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  for (;;) {
    const tail = crypto.randomBytes(2).toString('hex').toUpperCase();
    if (!(await ServiceOrder.exists({ orderNo: `SO-${day}-${tail}` }))) return { orderNo: `SO-${day}-${tail}`, invoiceNo: `INV-${day}-${tail}` };
  }
};

const nameOf = (u) => (u.userType === 'business'
  ? u.businessDetails?.contactPerson || u.businessDetails?.companyName
  : `${u.personalDetails?.firstName || ''} ${u.personalDetails?.lastName || ''}`.trim()) || u.email;
const phoneOf = (u) => u.businessDetails?.businessPhone || u.personalDetails?.phoneNumber || '';

// Put the order in the customer's support chat so an agent picks it up there
const postToChat = async (user, order) => {
  let conv = await Conversation.findOne({ userId: user._id });
  if (!conv) conv = await Conversation.create({ userId: user._id, userType: user.userType });
  const text = `New order ${order.orderNo}: ${order.service.name} — ${order.plan.name} (${dual(order)} upwards). Invoice ${order.invoice.number}.`
    + `\nPhone: ${order.contact.phone}${order.notes ? `\nNotes: ${order.notes}` : ''}`;
  await Message.create({ conversationId: conv._id, sender: user._id, senderType: 'user', content: text.slice(0, 2000) });
  await Conversation.findByIdAndUpdate(conv._id, { lastMessage: { content: `🧾 New order ${order.orderNo}`, createdAt: new Date(), senderType: 'user' }, $inc: { unreadByAdmin: 1 } });
};

// POST /api/service-orders  (signed-in customer)
exports.create = async (req, res) => {
  const picked = planFor(clean(req.body.service, 40), clean(req.body.plan, 60));
  if (!picked) return res.status(400).json({ success: false, message: 'Please choose a valid service and plan.' });
  const u = req.user;
  const contact = {
    name: clean(req.body.contact?.name, 120) || nameOf(u),
    email: u.email,
    phone: clean(req.body.contact?.phone, 40) || phoneOf(u),
    company: clean(req.body.contact?.company, 160) || u.businessDetails?.companyName || '',
  };
  if (!contact.phone || !/^[+\d][\d\s()-]{6,}$/.test(contact.phone)) return res.status(400).json({ success: false, message: 'Please enter a phone number we can call you on.' });

  // one open order per plan, so a double click doesn't create two
  const dupe = await ServiceOrder.findOne({ user: u._id, 'service.key': picked.service.key, 'plan.name': picked.plan.name, status: 'new', createdAt: { $gte: new Date(Date.now() - 10 * 60000) } });
  if (dupe) return res.status(200).json({ success: true, order: dupe, duplicate: true });

  const { orderNo, invoiceNo } = await newNumbers();
  const fx = await usdToLkr();
  const amounts = both(picked.plan.amount, picked.plan.currency, fx.rate);
  const order = await ServiceOrder.create({
    orderNo, user: u._id, customerType: u.userType, contact, ...picked, amounts, fx,
    notes: clean(req.body.notes, 1500),
    invoice: { number: invoiceNo, total: picked.plan.amount, currency: picked.plan.currency },
    history: [{ status: 'new', note: 'Order placed by customer', by: u._id }],
  });

  try { await postToChat(u, order); } catch (e) { console.error('service order chat', e.message); }
  notify(adminInbox(), `New service order · ${order.orderNo} · ${order.service.name}`, [
    `<b>New service order ${order.orderNo}</b>`,
    `${esc(order.service.name)} — ${esc(order.plan.name)} (${dual(order)} upwards)`,
    `${esc(contact.name)}${contact.company ? ` · ${esc(contact.company)}` : ''} · ${esc(contact.phone)} · ${esc(contact.email)}`,
    order.notes ? `Notes: ${esc(order.notes)}` : '',
    'Please contact the customer to confirm the details.',
  ].filter(Boolean));
  notify(contact.email, `Your WebPoint order ${order.orderNo}`, [
    `Hi ${esc(contact.name.split(' ')[0])},`,
    `Thanks for your order for <b>${esc(order.service.name)} — ${esc(order.plan.name)}</b>. Your invoice number is <b>${order.invoice.number}</b> (${dual(order)} upwards).`,
    'One of our agents will contact you shortly to confirm the details. You can also message us from your dashboard, or call 070-7312180 / 071-6646377.',
  ]);
  res.status(201).json({ success: true, order });
};

// GET /api/service-orders/my
exports.my = async (req, res) => {
  const orders = await ServiceOrder.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json({ success: true, orders });
};

// GET /api/service-orders/my/:id  (invoice view, own orders only)
exports.myOne = async (req, res) => {
  const order = /^[a-f\d]{24}$/i.test(req.params.id) ? await ServiceOrder.findOne({ _id: req.params.id, user: req.user._id }).lean() : null;
  if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
  res.json({ success: true, order });
};

// ── Team ──
exports.adminList = async (req, res) => {
  const q = {};
  if (req.query.status && ServiceOrder.STATUSES.includes(req.query.status)) q.status = req.query.status;
  const orders = await ServiceOrder.find(q).sort({ createdAt: -1 }).limit(200).lean();
  res.json({ success: true, orders });
};

exports.adminUpdate = async (req, res) => {
  const order = /^[a-f\d]{24}$/i.test(req.params.id) ? await ServiceOrder.findById(req.params.id) : null;
  if (!order) return res.status(404).json({ success: false, message: 'Order not found' });
  const status = clean(req.body.status, 20);
  const paid = req.body.invoiceStatus;
  if (status && !ServiceOrder.STATUSES.includes(status)) return res.status(400).json({ success: false, message: 'Unknown status' });
  if (paid && !['unpaid', 'paid', 'void'].includes(paid)) return res.status(400).json({ success: false, message: 'Unknown invoice status' });
  if (status) order.status = status;
  if (paid) order.invoice.status = paid;
  order.history.push({ status: order.status, note: clean(req.body.note, 500) || (paid ? `Invoice marked ${paid}` : undefined), by: req.user._id });
  await order.save();
  res.json({ success: true, order });
};
