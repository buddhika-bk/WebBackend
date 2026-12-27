// Company accounts: chart of accounts, money in and out, staff payments and project profit.
// Everything except "my payments" is only for admins, General Managers and Project Managers (see the route).
const crypto = require('crypto');
const Account = require('../models/Account');
const LedgerEntry = require('../models/LedgerEntry');
const Package = require('../models/Package');
const User = require('../models/User');
const { audit, nameOf } = require('../utils/audit');
const { toDay, today, isDay, lastMonths } = require('../utils/localDay');

const fail = (res, message, code = 400) => res.status(code).json({ success: false, message });
const isId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (list, f = (e) => e.amount) => round(list.reduce((s, e) => s + f(e), 0));
const newNo = (date) => `ACC-${date.slice(2).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
const DEBIT_SIDE = ['asset', 'expense'];
const LIVE = { voidedAt: null };
// waiting → received, or missing ("I did not get it") → received
const stateOf = (e) => (e.kind === 'staff-payment' ? e.answer || 'waiting' : null);

// ── Confirmed client payments go into the books by themselves ──
// Runs when the accounts are opened, so payments confirmed before this feature existed are included too.
const syncInvoices = async () => {
  const pkgs = await Package.find({ 'invoices.status': 'paid' }).select('title invoices').lean();
  const paid = pkgs.flatMap((p) => p.invoices.filter((i) => i.status === 'paid' && i.amount > 0).map((i) => ({ p, i, sourceKey: `invoice:${i._id}` })));
  if (!paid.length) return;
  const have = new Set(await LedgerEntry.distinct('sourceKey', { sourceKey: /^invoice:/ }));
  const add = paid.filter((x) => !have.has(x.sourceKey));
  if (!add.length) return;
  const [bank, income] = await Promise.all([Account.findOne({ key: 'bank' }), Account.findOne({ key: 'project-income' })]);
  for (const { p, i, sourceKey } of add) {
    const date = toDay(i.paidDate || i.paidOn || i.updatedAt || i.createdAt || Date.now());
    try {
      await LedgerEntry.updateOne({ sourceKey }, { $setOnInsert: {
        no: newNo(date), date, kind: 'income', amount: round(i.amount), debit: bank._id, credit: income._id,
        project: p._id, projectTitle: p.title, method: 'bank_transfer', reference: text(i.transactionId, 80), note: text(`${i.invoiceNo} · ${i.description || 'Project payment'}`, 300),
        createdBy: i.confirmedBy, createdByName: 'Confirmed client payment', sourceKey,
      } }, { upsert: true, runValidators: true });
    } catch (e) { if (e.code !== 11000) throw e; }
  }
};

exports.ready = async (req, res, next) => {
  await Account.ensureDefaults();
  await syncInvoices();
  res.set('Cache-Control', 'no-store');
  next();
};

const view = (e, acc) => ({
  _id: e._id, no: e.no, date: e.date, kind: e.kind, amount: e.amount,
  // the category, and where the money was kept
  account: acc.get(String(e.kind === 'income' ? e.credit : e.debit)), money: acc.get(String(e.kind === 'income' ? e.debit : e.credit)),
  project: e.project ? { _id: e.project, title: e.projectTitle } : null,
  staff: e.staff ? { _id: e.staff, name: e.staffName } : null,
  method: e.method, reference: e.reference, note: e.note, by: e.createdByName, createdAt: e.createdAt,
  state: stateOf(e), stateAt: e.answerAt, stateNote: e.answerNote,
  automatic: e.sourceKey.startsWith('invoice:'),
  voided: e.voidedAt ? { at: e.voidedAt, by: e.voidedByName, reason: e.voidReason } : null,
});
const accountMap = async () => new Map((await Account.find().lean()).map((a) => [String(a._id), { _id: a._id, code: a.code, name: a.name, type: a.type }]));

const totalsOf = (list) => {
  const of = (k) => sum(list.filter((e) => e.kind === k));
  const income = of('income'); const staff = of('staff-payment'); const other = of('expense');
  return { income, staff, other, expenses: round(staff + other), profit: round(income - staff - other) };
};
const period = (q) => {
  const f = {};
  if (isDay(q.from)) f.$gte = q.from;
  if (isDay(q.to)) f.$lte = q.to;
  return Object.keys(f).length ? { date: f } : {};
};

// GET /api/accounts/summary?from&to
exports.summary = async (req, res) => {
  const [all, accounts, pkgs] = await Promise.all([
    LedgerEntry.find(LIVE).select('date kind amount debit credit project projectTitle staff staffName answer').lean(),
    Account.find().sort({ code: 1 }).lean(),
    Package.find().select('title status price').lean(),
  ]);
  const { date } = period(req.query);
  const list = all.filter((e) => !date || ((!date.$gte || e.date >= date.$gte) && (!date.$lte || e.date <= date.$lte)));

  const group = (rows, key) => rows.reduce((m, e) => { const k = String(e[key]); if (!m.has(k)) m.set(k, []); m.get(k).push(e); return m; }, new Map());
  const info = new Map(pkgs.map((p) => [String(p._id), p]));
  const projects = [...group(list.filter((e) => e.project), 'project')].map(([id, rows]) => ({
    _id: id, title: info.get(id)?.title || rows[0].projectTitle, status: info.get(id)?.status || 'deleted', ...totalsOf(rows),
  })).sort((a, b) => b.income + b.expenses - a.income - a.expenses);
  const staff = [...group(list.filter((e) => e.kind === 'staff-payment'), 'staff')].map(([id, rows]) => ({
    _id: id, name: rows[0].staffName, total: sum(rows), payments: rows.length, waiting: rows.filter((e) => !e.answer).length, missing: rows.filter((e) => e.answer === 'missing').length, last: rows.reduce((d, e) => (e.date > d ? e.date : d), ''),
  })).sort((a, b) => b.total - a.total);
  const expenses = [...group(list.filter((e) => e.kind === 'expense' || e.kind === 'staff-payment'), 'debit')]
    .map(([id, rows]) => ({ _id: id, name: accounts.find((a) => String(a._id) === id)?.name, total: sum(rows) })).sort((a, b) => b.total - a.total);

  const byMonth = new Map();
  for (const e of all) { const m = e.date.slice(0, 7); if (!byMonth.has(m)) byMonth.set(m, []); byMonth.get(m).push(e); }
  // Money we have now is always up to today's books, whatever period is chosen
  const balance = (id) => round(all.reduce((s, e) => s + (String(e.debit) === id ? e.amount : 0) - (String(e.credit) === id ? e.amount : 0), 0));
  res.json({
    success: true, today: today(), totals: totalsOf(list), projects, staff, expenses,
    money: accounts.filter((a) => a.type === 'asset').map((a) => ({ _id: a._id, name: a.name, balance: balance(String(a._id)) })),
    months: lastMonths(6).map((m) => { const { income, expenses: out, profit } = totalsOf(byMonth.get(m) || []); return { month: m, income, expenses: out, profit }; }),
  });
};

// GET /api/accounts/options — what the "record" forms offer
exports.options = async (req, res) => {
  const [accounts, pkgs] = await Promise.all([
    Account.find({ active: true }).sort({ code: 1 }).select('key code name type').lean(),
    Package.find().select('title status members').populate('members.user', 'email staffDetails').sort({ createdAt: -1 }).lean(),
  ]);
  res.json({
    success: true, today: today(), accounts,
    projects: pkgs.map((p) => {
      // Someone who left the project can still be paid for the work they did
      const people = new Map();
      for (const m of p.members || []) if (m.user) { const id = String(m.user._id); people.set(id, { _id: id, name: m.user.staffDetails?.fullName || m.user.email, role: m.role, active: m.active || people.get(id)?.active || false }); }
      return { _id: p._id, title: p.title, status: p.status, members: [...people.values()].sort((a, b) => b.active - a.active) };
    }),
  });
};

// GET /api/accounts/entries?from&to&kind&project&staff&account&q&page
exports.entries = async (req, res) => {
  const q = req.query;
  const filter = { ...period(q) };
  if (LedgerEntry.KINDS.includes(q.kind)) filter.kind = q.kind;
  if (['waiting', 'received', 'missing'].includes(q.state)) Object.assign(filter, { kind: 'staff-payment', voidedAt: null, answer: q.state === 'waiting' ? null : q.state });
  if (isId(q.project)) filter.project = q.project;
  if (isId(q.staff)) filter.staff = q.staff;
  const and = [];
  if (isId(q.account)) and.push({ $or: [{ debit: q.account }, { credit: q.account }] });
  const s = text(q.q, 60);
  if (s) { const rx = new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); and.push({ $or: ['no', 'note', 'reference', 'projectTitle', 'staffName'].map((k) => ({ [k]: rx })) }); }
  if (and.length) filter.$and = and;
  const size = 50; const page = Math.max(1, Math.min(10000, parseInt(q.page, 10) || 1));
  const [rows, total, acc] = await Promise.all([
    LedgerEntry.find(filter).sort({ date: -1, createdAt: -1 }).skip((page - 1) * size).limit(size).lean(), LedgerEntry.countDocuments(filter), accountMap(),
  ]);
  res.json({ success: true, entries: rows.map((e) => view(e, acc)), total, page, pages: Math.max(1, Math.ceil(total / size)) });
};

// GET /api/accounts/projects/:id — one project's money
exports.project = async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 'Project not found', 404);
  const [rows, acc] = await Promise.all([LedgerEntry.find({ project: req.params.id }).sort({ date: -1, createdAt: -1 }).lean(), accountMap()]);
  res.json({ success: true, totals: totalsOf(rows.filter((e) => !e.voidedAt)), entries: rows.map((e) => view(e, acc)) });
};

// POST /api/accounts/entries  { kind, date, amount, project, staff, account, money, method, reference, note, requestId }
exports.record = async (req, res) => {
  const b = req.body || {};
  if (!LedgerEntry.KINDS.includes(b.kind)) return fail(res, 'Choose what you want to record.');
  const amount = round(Number(b.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) return fail(res, 'Enter an amount greater than zero.');
  if (!isDay(b.date)) return fail(res, 'Choose a valid date.');
  if (b.date > today()) return fail(res, 'The date cannot be in the future. Record the payment when the money is paid.');
  if (!/^[\w-]{8,64}$/.test(b.requestId || '')) return fail(res, 'Please refresh the page and try again.');
  const sourceKey = `req:${req.user._id}:${b.requestId}`;
  const again = async () => LedgerEntry.findOne({ sourceKey }).lean();
  const before = await again();
  if (before) return res.json({ success: true, duplicate: true, entry: view(before, await accountMap()) }); // double click or retry

  const pick = async (id, types) => (isId(id) ? Account.findOne({ _id: id, active: true, type: { $in: types } }).lean() : null);
  const money = b.money ? await pick(b.money, ['asset', ...(b.kind === 'transfer' ? ['liability', 'equity'] : [])]) : await Account.findOne({ key: 'bank' }).lean();
  if (!money) return fail(res, b.kind === 'transfer' ? 'Choose where the money comes from.' : 'Choose the cash or bank account.');
  let account;
  if (b.kind === 'staff-payment') account = await Account.findOne({ key: 'staff-payments' }).lean();
  else account = await pick(b.account, b.kind === 'income' ? ['income'] : b.kind === 'expense' ? ['expense'] : ['asset', 'liability', 'equity']);
  if (!account) return fail(res, b.kind === 'transfer' ? 'Choose where the money goes.' : 'Choose an account for this.');
  if (String(account._id) === String(money._id)) return fail(res, 'Choose two different accounts.');

  const doc = {
    date: b.date, kind: b.kind, amount, sourceKey, no: newNo(b.date),
    debit: b.kind === 'income' ? money._id : account._id, credit: b.kind === 'income' ? account._id : money._id,
    method: LedgerEntry.METHODS.includes(b.method) ? b.method : 'bank_transfer', reference: text(b.reference, 80), note: text(b.note, 300),
    createdBy: req.user._id, createdByName: nameOf(req.user),
  };
  if (b.kind === 'staff-payment' && !isId(b.project)) return fail(res, 'Choose the project this payment is for.');
  if (b.project && b.kind !== 'transfer') {
    const pkg = isId(b.project) && await Package.findById(b.project).select('title members').lean();
    if (!pkg) return fail(res, 'Project not found', 404);
    doc.project = pkg._id; doc.projectTitle = pkg.title;
    if (b.kind === 'staff-payment') {
      const onTeam = isId(b.staff) && (pkg.members || []).some((m) => String(m.user) === b.staff);
      const person = onTeam && await User.findOne({ _id: b.staff, userType: 'staff' }).lean();
      if (!person) return fail(res, 'Choose a staff member who is assigned to this project.');
      doc.staff = person._id; doc.staffName = nameOf(person);
    }
  }
  let entry;
  try { entry = await LedgerEntry.create(doc); } catch (e) {
    const same = e.code === 11000 && await again();
    if (same) return res.json({ success: true, duplicate: true, entry: view(same, await accountMap()) });
    throw e;
  }
  await audit(req, { entity: { type: 'ledger', id: String(entry._id) }, action: 'ledger.recorded', toState: entry.kind, meta: { no: entry.no, amount, project: doc.projectTitle, staff: doc.staffName } });
  res.status(201).json({ success: true, entry: view(entry, await accountMap()) });
};

// POST /api/accounts/entries/:id/void  { reason }
exports.voidEntry = async (req, res) => {
  const reason = text(req.body?.reason, 200);
  if (!isId(req.params.id)) return fail(res, 'Entry not found', 404);
  if (!reason) return fail(res, 'Write why you are cancelling this entry.');
  const entry = await LedgerEntry.findById(req.params.id).lean();
  if (!entry) return fail(res, 'Entry not found', 404);
  if (entry.sourceKey.startsWith('invoice:')) return fail(res, 'This came from a confirmed client invoice. If you gave the money back, record it as an expense for the project.');
  const done = await LedgerEntry.findOneAndUpdate({ _id: entry._id, ...LIVE }, { voidedAt: new Date(), voidedBy: req.user._id, voidedByName: nameOf(req.user), voidReason: reason }, { new: true });
  if (!done) return fail(res, 'This entry is already cancelled.', 409);
  await audit(req, { entity: { type: 'ledger', id: String(done._id) }, action: 'ledger.cancelled', fromState: done.kind, comment: reason, meta: { no: done.no, amount: done.amount } });
  res.json({ success: true, entry: view(done, await accountMap()) });
};

// ── Chart of accounts ─────────────────────────────────
exports.chart = async (req, res) => {
  const [accounts, sides] = await Promise.all([
    Account.find().sort({ code: 1 }).lean(),
    LedgerEntry.aggregate([{ $match: LIVE }, { $facet: {
      debit: [{ $group: { _id: '$debit', t: { $sum: '$amount' }, n: { $sum: 1 } } }], credit: [{ $group: { _id: '$credit', t: { $sum: '$amount' }, n: { $sum: 1 } } }],
    } }]),
  ]);
  const get = (side, id) => sides[0][side].find((x) => String(x._id) === String(id)) || { t: 0, n: 0 };
  res.json({ success: true, accounts: accounts.map((a) => {
    const d = get('debit', a._id); const c = get('credit', a._id);
    return { _id: a._id, code: a.code, name: a.name, type: a.type, description: a.description, active: a.active, system: !!a.key,
      balance: round(DEBIT_SIDE.includes(a.type) ? d.t - c.t : c.t - d.t), entries: d.n + c.n };
  }) });
};

const accountError = (res, e) => {
  if (e.code === 11000) return fail(res, 'Another account already uses this number.', 409);
  if (e.errors) return fail(res, e.errors.code ? 'The account number must be 3 to 6 digits.' : 'Give the account a name (up to 60 letters).');
  throw e;
};
exports.addAccount = async (req, res) => {
  const { type } = req.body || {};
  if (!Account.TYPES.includes(type)) return fail(res, 'Choose the type of account.');
  try {
    const a = await Account.create({ type, code: text(req.body.code, 10), name: text(req.body.name, 100), description: text(req.body.description, 200), createdBy: req.user._id });
    await audit(req, { entity: { type: 'account', id: String(a._id) }, action: 'account.created', meta: { code: a.code, name: a.name } });
    return res.status(201).json({ success: true, account: a });
  } catch (e) { return accountError(res, e); }
};
// Number, name, description and on/off. The type stays, because it decides how past entries count.
exports.editAccount = async (req, res) => {
  const a = isId(req.params.id) && await Account.findById(req.params.id);
  if (!a) return fail(res, 'Account not found', 404);
  const b = req.body || {};
  if (b.active === false && a.key) return fail(res, 'The system uses this account, so it cannot be switched off.');
  if (b.code !== undefined) a.code = text(b.code, 10);
  if (b.name !== undefined) a.name = text(b.name, 100);
  if (b.description !== undefined) a.description = text(b.description, 200);
  if (typeof b.active === 'boolean') a.active = b.active;
  try {
    await a.save();
    await audit(req, { entity: { type: 'account', id: String(a._id) }, action: 'account.updated', meta: { code: a.code, name: a.name, active: a.active } });
    return res.json({ success: true, account: a });
  } catch (e) { return accountError(res, e); }
};

// ── The signed-in person's own payments ───────────────
exports.mine = async (req, res) => {
  const rows = await LedgerEntry.find({ staff: req.user._id, kind: 'staff-payment' }).sort({ date: -1, createdAt: -1 }).lean();
  const live = rows.filter((e) => !e.voidedAt);
  const now = today();
  const projects = new Map();
  for (const e of live) projects.set(String(e.project), { title: e.projectTitle, total: round((projects.get(String(e.project))?.total || 0) + e.amount) });
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    totals: { all: sum(live), received: sum(live.filter((e) => e.answer === 'received')), waiting: sum(live.filter((e) => e.answer !== 'received')), month: sum(live.filter((e) => e.date.slice(0, 7) === now.slice(0, 7))), year: sum(live.filter((e) => e.date.slice(0, 4) === now.slice(0, 4))) },
    projects: [...projects.values()].sort((a, b) => b.total - a.total),
    payments: rows.map((e) => ({ _id: e._id, no: e.no, date: e.date, amount: e.amount, project: e.projectTitle, method: e.method, reference: e.reference, note: e.note, state: stateOf(e), stateAt: e.answerAt, stateNote: e.answerNote, cancelled: e.voidedAt ? e.voidReason : null })),
  });
};

// POST /api/accounts/my-payments/:id/answer  { received: true } or { received: false, note }
exports.answer = async (req, res) => {
  const received = req.body?.received;
  if (typeof received !== 'boolean') return fail(res, 'Choose whether you received this payment.');
  if (!isId(req.params.id)) return fail(res, 'Payment not found', 404);
  const mine = { _id: req.params.id, staff: req.user._id, kind: 'staff-payment' };
  const note = received ? '' : text(req.body.note, 200);
  // "Received" is final, and a cancelled payment cannot be answered
  const done = await LedgerEntry.findOneAndUpdate({ ...mine, ...LIVE, answer: { $ne: 'received' } }, { answer: received ? 'received' : 'missing', answerAt: new Date(), answerNote: note }, { new: true });
  if (!done) {
    const e = await LedgerEntry.findOne(mine).select('voidedAt answer').lean();
    if (!e) return fail(res, 'Payment not found', 404);
    if (e.voidedAt) return fail(res, 'This payment was cancelled.', 409);
    return received ? res.json({ success: true, state: 'received' }) : fail(res, 'You already confirmed that you received this payment.', 409);
  }
  await audit(req, { entity: { type: 'ledger', id: String(done._id) }, action: received ? 'ledger.received' : 'ledger.not_received', toState: done.answer, comment: note, meta: { no: done.no, amount: done.amount } });
  return res.json({ success: true, state: done.answer });
};
