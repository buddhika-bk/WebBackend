// Notification feed for admins and staff. Everything is filtered by what the viewer may see:
// - staff only get project events from projects they are an active member of (admins: all projects)
// - money/client events need 'projects.client'; customer chats need 'messages.view';
//   orders need 'orders.view'; new customers need 'users.view'
// - progress items depend on the viewer's job in the workflow (author, supervisor, PM)
const Package = require('../models/Package');
const ProgressUpdate = require('../models/ProgressUpdate');
const AuditLog = require('../models/AuditLog');
const Conversation = require('../models/Conversation');
const Order = require('../models/Order');
const ServiceOrder = require('../models/ServiceOrder');
const User = require('../models/User');
const LedgerEntry = require('../models/LedgerEntry');
const { dueFor } = require('./privateMoneyController');
const { TeamConversation } = require('../models/TeamChat');
const { permissionsFor, memberRoleFor, leadsProject } = require('../middleware/authMiddleware');
const { allowedFor } = require('../utils/permissions');

const DAYS = 60;
const ROLE = { pm: 'project manager', developer: 'developer', supervisor: 'supervisor', designer: 'designer' };
const money = (n) => `LKR ${Number(n || 0).toLocaleString('en-US')}`;
const nameOf = (u) => (!u ? 'A customer' : u.userType === 'business'
  ? u.businessDetails?.companyName || u.email
  : `${u.personalDetails?.firstName || ''} ${u.personalDetails?.lastName || ''}`.trim() || u.email);
const short = (s, n = 90) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s || '');

// Project events from the audit trail, and who may see each one
const AUDIT = {
  'project.created':                   { type: 'project',  title: (e, p) => `New project · ${p.title}`, body: (e) => `Created by ${e.actor?.name || 'an admin'}` },
  'project.hold_updated':              { type: 'alert',    title: (e, p) => `${e.toState === 'on-hold' ? 'Project put on hold' : 'Project back in progress'} · ${p.title}`, body: (e) => e.comment || `By ${e.actor?.name || 'the project manager'}` },
  'progress.updated':                  { type: 'progress', title: (e, p) => `Progress set to ${e.meta?.progressTo ?? '?'}% · ${p.title}`, body: (e) => e.comment || `By ${e.actor?.name || 'the project manager'}` },
  'invoice.created':                   { type: 'invoice',  client: true, title: (e, p) => `Invoice ${e.meta?.invoiceNo || ''} sent · ${p.title}`, body: (e) => money(e.meta?.amount) },
  'invoice.payment_reference_submitted': { type: 'payment', client: true, action: true, title: (e, p) => `Client reported a payment · ${p.title}`, body: (e) => `${e.meta?.invoiceNo || 'Invoice'} · ${e.meta?.transactionId ? `reference ${e.meta.transactionId}` : 'payment slip attached'} — please check` },
  'invoice.payment_confirmed':         { type: 'payment',  client: true, title: (e, p) => `Payment confirmed · ${p.title}`, body: (e) => e.meta?.invoiceNo || '' },
  'invoice.payment_rejected':          { type: 'alert',    client: true, title: (e, p) => `Payment sent back to client · ${p.title}`, body: (e) => [e.meta?.invoiceNo, e.comment].filter(Boolean).join(' · ') },
  'agreement.sent':                    { type: 'agreement', client: true, title: (e, p) => `Agreement sent to client · ${p.title}`, body: (e) => e.meta?.title || '' },
  'agreement.signed':                  { type: 'agreement', client: true, title: (e, p) => `Client signed an agreement · ${p.title}`, body: (e) => e.meta?.title || e.comment || '' },
  'agreement.declined':                { type: 'alert',    client: true, title: (e, p) => `Client declined an agreement · ${p.title}`, body: (e) => e.comment || e.meta?.title || '' },
  'member.assigned':                   { type: 'team',     title: (e, p, me) => (e.entity?.id === me ? `You were added to ${p.title}` : `Team change · ${p.title}`), body: (e, p, me) => (e.entity?.id === me ? `Your role: ${ROLE[e.toState] || e.toState}` : `${e.meta?.name || 'A member'} joined as ${ROLE[e.toState] || e.toState}`), mineOrPm: true },
  'member.removed':                    { type: 'team',     title: (e, p, me) => (e.entity?.id === me ? `You were removed from ${p.title}` : `Team change · ${p.title}`), body: (e) => `${e.meta?.name || 'A member'} left the project`, mineOrPm: true },
};

const buildStaffFeed = async (user) => {
  const me = String(user._id);
  const isAdmin = user.userType === 'admin';
  const perms = await permissionsFor(user);
  const has = (p) => isAdmin || (perms.includes(p) && allowedFor(user.staffRole, p));
  const since = new Date(Date.now() - DAYS * 864e5);
  const items = [];
  const add = (o) => o.at && new Date(o.at) >= since && items.push({ ...o, at: new Date(o.at) });

  // ── Projects I can see ──
  const pkgQuery = isAdmin ? {} : { members: { $elemMatch: { user: user._id, active: true } } };
  const pkgs = has('packages.view') || isAdmin
    ? await Package.find(pkgQuery).select('title members').lean() : [];
  const byId = new Map(pkgs.map((p) => [String(p._id), p]));
  const roleIn = (p) => (isAdmin ? 'admin' : memberRoleFor(p, user._id));
  const ids = pkgs.map((p) => p._id);

  if (ids.length) {
    // Audit trail events (other people's actions)
    const logs = await AuditLog.find({ projectId: { $in: ids }, at: { $gte: since }, action: { $in: Object.keys(AUDIT) }, 'actor.id': { $ne: user._id } })
      .sort({ at: -1 }).limit(300).lean();
    for (const e of logs) {
      const rule = AUDIT[e.action]; const p = byId.get(String(e.projectId));
      if (!rule || !p) continue;
      const role = roleIn(p);
      if (rule.client && !has('projects.client')) continue;
      if (rule.mineOrPm && !(e.entity?.id === me || role === 'pm' || role === 'admin')) continue;
      add({ id: `a-${e._id}`, type: rule.type, title: rule.title(e, p, me), body: short(rule.body(e, p, me)), at: e.at, tab: 'packages', projectId: String(p._id), action: !!rule.action });
    }

    // Progress workflow: what needs me, and what happened to my submissions
    const ups = await ProgressUpdate.find({ project: { $in: ids }, updatedAt: { $gte: since } })
      .select('project author status summary progress history createdAt updatedAt').populate('author', 'staffDetails email').lean();
    for (const u of ups) {
      const p = byId.get(String(u.project)); if (!p) continue;
      const role = roleIn(p);
      const hasSup = (p.members || []).some((m) => m.active && m.role === 'supervisor');
      const who = u.author?.staffDetails?.fullName || u.author?.email || 'A team member';
      const mine = String(u.author?._id) === me;
      const lead = role === 'pm' || role === 'admin' || (!mine && leadsProject(user, role));
      const last = (u.history || [])[u.history.length - 1];
      if (u.status === 'submitted' && !mine && ((role !== 'pm' && role !== 'admin' && (role === 'supervisor' || lead) && has('progress.verify')) || (!hasSup && lead && has('progress.approve')))) {
        add({ id: `pu-s-${u._id}`, type: 'progress', action: true, title: `Progress to ${hasSup ? 'check' : 'review'} · ${p.title}`, body: short(`${who}: ${u.progress}% — ${u.summary}`), at: last?.at || u.createdAt, tab: 'packages', projectId: String(p._id) });
      }
      if (u.status === 'verified' && lead && has('progress.approve')) {
        add({ id: `pu-v-${u._id}`, type: 'progress', action: true, title: `Verified progress ready to approve · ${p.title}`, body: short(`${who}: ${u.progress}% — ${u.summary}`), at: last?.at || u.updatedAt, tab: 'packages', projectId: String(p._id) });
      }
      if (mine && last && String(last.by) !== me && ['verified', 'approved', 'sent_back', 'rejected'].includes(last.action)) {
        const T = { verified: 'Your progress was verified', approved: 'Your progress was approved and shared with the client', sent_back: 'Changes requested on your progress', rejected: 'Your progress was rejected' };
        add({ id: `pu-m-${u._id}-${u.history.length}`, type: last.action === 'approved' || last.action === 'verified' ? 'success' : 'alert', action: last.action === 'sent_back', title: `${T[last.action]} · ${p.title}`, body: short(last.comment || u.summary), at: last.at, tab: 'packages', projectId: String(p._id) });
      }
    }
  }

  // ── Customer messages ──
  if (has('messages.view')) {
    const convs = await Conversation.find({ unreadByAdmin: { $gt: 0 } }).populate('userId', 'email userType personalDetails businessDetails').sort({ updatedAt: -1 }).limit(30).lean();
    for (const c of convs) {
      add({ id: `cm-${c._id}-${new Date(c.lastMessage?.createdAt || c.updatedAt).getTime()}`, type: 'message', action: true, title: `${c.unreadByAdmin} new message${c.unreadByAdmin > 1 ? 's' : ''} from ${nameOf(c.userId)}`, body: short(c.lastMessage?.content), at: c.lastMessage?.createdAt || c.updatedAt, tab: 'messages', userId: String(c.userId?._id || '') });
    }
  }

  // ── Orders & trials ──
  if (has('orders.view')) {
    const orders = await Order.find({ updatedAt: { $gte: since } }).select('orderNo product status history pendingChange business contact createdAt updatedAt').lean();
    for (const o of orders) {
      const who = o.business?.companyName || o.contact?.name || 'A customer';
      (o.history || []).forEach((h, i) => {
        if (h.status === 'trial-requested') add({ id: `o-${o._id}-${i}`, type: 'order', action: o.status === 'trial-requested', title: `New ${o.product?.name || 'system'} trial request`, body: `${who} · ${o.orderNo}`, at: h.at, tab: 'orders', orderNo: o.orderNo });
        if (h.status === 'change-requested') add({ id: `o-${o._id}-${i}`, type: 'order', action: !!o.pendingChange, title: `Plan change requested · ${o.product?.name || ''}`, body: `${who} · ${o.orderNo}`, at: h.at, tab: 'orders', orderNo: o.orderNo });
        if (h.status === 'cancelled' && String(h.by || '') !== me) add({ id: `o-${o._id}-${i}`, type: 'alert', title: `Order cancelled · ${o.product?.name || ''}`, body: `${who} · ${o.orderNo}`, at: h.at, tab: 'orders', orderNo: o.orderNo });
      });
    }
    const sorders = await ServiceOrder.find({ createdAt: { $gte: since } }).select('orderNo service plan contact status createdAt').lean();
    sorders.forEach((o) => add({ id: `so-${o._id}`, type: 'order', action: o.status === 'new', title: `New service order · ${o.service.name}`, body: `${o.contact.company || o.contact.name} · ${o.plan.name} · ${o.orderNo}`, at: o.createdAt, tab: 'orders', orderNo: o.orderNo }));
  }

  // ── New customers ──
  if (has('users.view')) {
    const users = await User.find({ userType: { $in: ['personal', 'business'] }, createdAt: { $gte: since } }).select('email userType personalDetails businessDetails createdAt').sort({ createdAt: -1 }).limit(30).lean();
    users.forEach((u) => add({ id: `u-${u._id}`, type: 'user', title: `New ${u.userType} customer`, body: nameOf(u), at: u.createdAt, tab: 'users', userId: String(u._id) }));
  }

  // ── Money: payments made to me, and my own private reminders ──
  const paid = await LedgerEntry.find({ staff: user._id, kind: 'staff-payment', voidedAt: null, createdAt: { $gte: since } }).select('amount projectTitle createdAt answer').sort({ createdAt: -1 }).limit(30).lean();
  paid.forEach((e) => add(e.answer === 'received'
    ? { id: `pay-${e._id}`, type: 'payment', title: `You received ${money(e.amount)}`, body: `For ${e.projectTitle}`, at: e.createdAt, tab: 'profile' }
    : { id: `pay-${e._id}`, type: 'payment', action: true, title: `${money(e.amount)} was sent to you`, body: `For ${e.projectTitle}. Confirm when you receive it.`, at: e.createdAt, tab: 'profile' }));
  if (has('accounts.manage')) { // what the staff answered, for the people who run the accounts
    const answers = await LedgerEntry.find({ answerAt: { $gte: since }, voidedAt: null, staff: { $ne: user._id } }).select('amount projectTitle staffName answer answerAt answerNote').sort({ answerAt: -1 }).limit(30).lean();
    answers.forEach((e) => add(e.answer === 'received'
      ? { id: `ans-${e._id}-r`, type: 'success', title: `${e.staffName} received ${money(e.amount)}`, body: `For ${e.projectTitle}`, at: e.answerAt, tab: 'accounts' }
      : { id: `ans-${e._id}-m`, type: 'alert', action: true, title: `${e.staffName} did not get ${money(e.amount)}`, body: short(e.answerNote || `For ${e.projectTitle}`), at: e.answerAt, tab: 'accounts' }));
  }
  const due = await dueFor(user._id).catch(() => []);
  due.forEach((s) => add({ id: `due-${s._id}-${s.due}`, type: 'alert', action: true, title: `${s.type === 'in' ? 'Money expected' : 'Payment due'}: ${s.title}`, body: `${money(s.amount)} · only you can see this`, at: new Date(Math.max(new Date(`${s.due}T00:00:00+05:30`), since)), tab: 'my-money' })); // a very late bill still shows

  // ── Team chat ──
  const tconvs = await TeamConversation.find({ members: user._id, 'lastMessage.at': { $gte: since } }).select('type name lastMessage reads members').populate('lastMessage.sender', 'staffDetails email').lean();
  for (const c of tconvs) {
    const read = c.reads?.find((r) => String(r.user) === me)?.at || new Date(0);
    const sender = c.lastMessage?.sender;
    if (!sender || String(sender._id) === me || new Date(c.lastMessage.at) <= read) continue;
    const from = sender.staffDetails?.fullName || sender.email;
    add({ id: `tc-${c._id}-${new Date(c.lastMessage.at).getTime()}`, type: 'chat', title: c.type === 'group' ? `${from} in ${c.name || 'a group'}` : `New message from ${from}`, body: short(c.lastMessage.text || '📎 Attachment'), at: c.lastMessage.at, tab: 'team-chat' });
  }

  return items.sort((a, b) => b.at - a.at).slice(0, 100);
};

exports.list = async (req, res) => {
  const items = await buildStaffFeed(req.user);
  const readAt = req.user.notificationsReadAt || new Date(0);
  const out = items.map((i) => ({ ...i, unread: i.at > readAt }));
  res.json({ success: true, items: out, unread: out.filter((i) => i.unread).length, readAt });
};
exports.buildStaffFeed = buildStaffFeed;
