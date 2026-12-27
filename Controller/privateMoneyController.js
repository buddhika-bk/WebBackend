// "My money": each team member's own income, spending and payment schedule.
// Private by design: every query is limited to the signed-in person, there is no admin or manager view,
// nothing is written to the audit log, and the notes are encrypted before they are stored.
const mongoose = require('mongoose');
const { PrivateRecord, PrivateVault } = require('../models/PrivateMoney');
const vault = require('../utils/privateVault');
const { today, isDay, addDays, addMonths, lastDay, lastMonths } = require('../utils/localDay');

const PASS_MS = 60 * 60 * 1000; // the PIN is asked again after an hour
const MAX_RECORDS = 10000;
const REPEATS = ['none', 'weekly', 'monthly', 'yearly'];
const fail = (res, message, code = 400, extra) => res.status(code).json({ success: false, message, ...extra });
const isId = (v) => /^[a-f\d]{24}$/i.test(String(v || ''));
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const PIN = /^\d{4,12}$/;

const getVault = async (owner) => {
  const found = await PrivateVault.findOne({ owner });
  if (found) return found;
  const key = await vault.wrapKey(owner, vault.newDataKey());
  try { return await PrivateVault.create({ owner, key }); } catch (e) { if (e.code === 11000) return PrivateVault.findOne({ owner }); throw e; }
};

// Opens the person's data key: directly without a PIN, or with the pass they got for the right PIN
exports.unlock = async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const me = String(req.user._id);
  const v = await getVault(me);
  req.vault = v;
  req.dataKey = v.salt ? vault.readPass(me, v.version, req.get('X-Money-Pass')) : await vault.unwrapKey(me, v.key);
  if (req.dataKey) return next();
  if (v.salt) return fail(res, 'Enter your PIN to open My money.', 423, { locked: true });
  return fail(res, 'Your private notes cannot be opened on this server. The key file may be missing; ask for it to be restored from the backup.', 503);
};

const readAll = async (req, kind) => {
  const me = String(req.user._id);
  const rows = await PrivateRecord.find({ owner: me, ...(kind ? { kind } : {}) }).lean();
  return rows.map((r) => ({ _id: String(r._id), kind: r.kind, createdAt: r.createdAt, raw: r.data, ...vault.openRecord(req.dataKey, me, r._id, r.data) })).filter((r) => r.amount);
};
const add = async (req, kind, value) => {
  const _id = new mongoose.Types.ObjectId();
  await PrivateRecord.create({ _id, owner: req.user._id, kind, data: vault.sealRecord(req.dataKey, String(req.user._id), _id, value) });
  return { _id, ...value };
};
const one = async (req, kind) => {
  if (!isId(req.params.id)) return null;
  const r = await PrivateRecord.findOne({ _id: req.params.id, owner: req.user._id, kind });
  const value = r && vault.openRecord(req.dataKey, String(req.user._id), r._id, r.data);
  return value && { row: r, value };
};
// Saves only if nobody changed the record meanwhile (second tab, double click)
const change = async (req, row, value) => (await PrivateRecord.updateOne({ _id: row._id, owner: req.user._id, data: row.data },
  { data: vault.sealRecord(req.dataKey, String(req.user._id), row._id, value) })).modifiedCount === 1;
const full = async (req) => (await PrivateRecord.countDocuments({ owner: req.user._id })) >= MAX_RECORDS;

const common = (b) => {
  const amount = round(Number(b?.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) return { error: 'Enter an amount greater than zero.' };
  return { type: b.type === 'in' ? 'in' : 'out', amount, category: text(b.category, 40) || 'Other', note: text(b.note, 300) };
};
const entryFrom = (b) => {
  const v = common(b);
  if (!v.error && !isDay(b.date)) return { error: 'Choose a valid date.' };
  return v.error ? v : { ...v, date: b.date };
};
const scheduleFrom = (b, old) => {
  const v = common(b);
  if (v.error) return v;
  const title = text(b.title, 80);
  if (!title) return { error: 'Give this payment a name, for example “Rent”.' };
  if (!isDay(b.due)) return { error: 'Choose the date it is due.' };
  return { ...v, title, due: b.due, repeat: REPEATS.includes(b.repeat) ? b.repeat : 'none', day: old?.due === b.due ? old.day : Number(b.due.slice(8)) };
};
// The 31st becomes the 28th/30th in short months, then goes back to the 31st
const nextDue = (s) => {
  if (s.repeat === 'weekly') return addDays(s.due, 7);
  const m = addMonths(s.due.slice(0, 7), s.repeat === 'yearly' ? 12 : 1);
  return `${m}-${String(Math.min(s.day, lastDay(m))).padStart(2, '0')}`;
};

// GET /api/my-money?month=YYYY-MM
exports.overview = async (req, res) => {
  const now = today();
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(req.query.month) ? req.query.month : now.slice(0, 7);
  const all = await readAll(req);
  const entries = all.filter((r) => r.kind === 'entry');
  const total = (list, type) => round(list.filter((e) => e.type === type).reduce((s, e) => s + e.amount, 0));
  const of = (list) => { const i = total(list, 'in'); const o = total(list, 'out'); return { in: i, out: o, left: round(i - o) }; };
  const inMonth = entries.filter((e) => e.date.slice(0, 7) === month).sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
  const cats = {};
  inMonth.filter((e) => e.type === 'out').forEach((e) => { cats[e.category] = round((cats[e.category] || 0) + e.amount); });
  const schedules = all.filter((r) => r.kind === 'schedule' && !r.done).sort((a, b) => (a.due < b.due ? -1 : 1));
  // Everything still to pay or receive until the end of this month, including late ones
  const monthEnd = `${now.slice(0, 7)}-31`;
  const strip = ({ raw, kind, createdAt, day, ...r }) => r;
  res.json({
    success: true, today: now, month, pin: !!req.vault.salt,
    totals: of(inMonth), balance: of(entries).left,
    due: of(schedules.filter((s) => s.due <= monthEnd)),
    categories: Object.entries(cats).map(([name, t]) => ({ name, total: t })).sort((a, b) => b.total - a.total),
    months: lastMonths(6, month).map((m) => ({ month: m, ...of(entries.filter((e) => e.date.slice(0, 7) === m)) })),
    entries: inMonth.map(strip), schedules: schedules.map(strip),
  });
};

exports.addEntry = async (req, res) => {
  const v = entryFrom(req.body);
  if (v.error) return fail(res, v.error);
  if (await full(req)) return fail(res, 'You have reached the limit of saved notes. Delete some old ones first.');
  return res.status(201).json({ success: true, entry: await add(req, 'entry', v) });
};
exports.addSchedule = async (req, res) => {
  const v = scheduleFrom(req.body);
  if (v.error) return fail(res, v.error);
  if (await full(req)) return fail(res, 'You have reached the limit of saved notes. Delete some old ones first.');
  return res.status(201).json({ success: true, schedule: await add(req, 'schedule', v) });
};
const edit = (kind, read) => async (req, res) => {
  const found = await one(req, kind);
  if (!found) return fail(res, 'Not found', 404);
  const v = read(req.body, found.value);
  if (v.error) return fail(res, v.error);
  if (!(await change(req, found.row, v))) return fail(res, 'This was just changed somewhere else. Please refresh.', 409);
  return res.json({ success: true });
};
exports.editEntry = edit('entry', entryFrom);
exports.editSchedule = edit('schedule', scheduleFrom);
const remove = (kind) => async (req, res) => {
  const r = isId(req.params.id) && await PrivateRecord.deleteOne({ _id: req.params.id, owner: req.user._id, kind });
  return r?.deletedCount ? res.json({ success: true }) : fail(res, 'Not found', 404);
};
exports.removeEntry = remove('entry');
exports.removeSchedule = remove('schedule');

// POST /api/my-money/schedules/:id/done  { date, due } — note it as paid/received and move to the next date
exports.done = async (req, res) => {
  const found = await one(req, 'schedule');
  if (!found || found.value.done) return fail(res, 'Not found', 404);
  const s = found.value;
  if (req.body?.due !== s.due) return fail(res, 'This was already marked. Please refresh.', 409);
  const date = isDay(req.body?.date) ? req.body.date : today();
  const next = s.repeat === 'none' ? { ...s, done: true } : { ...s, due: nextDue(s) };
  if (!(await change(req, found.row, next))) return fail(res, 'This was already marked. Please refresh.', 409);
  try {
    await add(req, 'entry', { type: s.type, amount: s.amount, category: s.category, note: text(s.note ? `${s.title} · ${s.note}` : s.title, 300), date });
  } catch (e) { // put the schedule back, so nothing is lost
    await PrivateRecord.updateOne({ _id: found.row._id, owner: req.user._id }, { data: found.row.data });
    throw e;
  }
  return res.json({ success: true, next: s.repeat === 'none' ? null : next.due });
};

// ── PIN ───────────────────────────────────────────────
// Five wrong tries lock the PIN for 15 minutes. The try is counted before it is checked, so tries sent together all count.
const openWithPin = async (req, res, pin) => {
  const me = String(req.user._id);
  const v = await getVault(me);
  if (!v.salt) { fail(res, 'You have not set a PIN.'); return null; }
  const now = new Date();
  await PrivateVault.updateOne({ owner: me, lockedUntil: { $lte: now } }, { $set: { fails: 0 }, $unset: { lockedUntil: 1 } });
  const slot = await PrivateVault.findOneAndUpdate({ owner: me, fails: { $lt: 5 } }, { $inc: { fails: 1 } }, { new: true });
  if (!slot) {
    await PrivateVault.updateOne({ owner: me, lockedUntil: null }, { lockedUntil: new Date(Date.now() + 15 * 60000) });
    fail(res, 'Too many wrong tries. Try again in 15 minutes.', 429); return null;
  }
  if (slot.fails === 5) await PrivateVault.updateOne({ owner: me }, { lockedUntil: new Date(Date.now() + 15 * 60000) });
  const dataKey = PIN.test(pin || '') ? await vault.unwrapKey(me, slot.key, pin, slot.salt) : null;
  if (!dataKey) { fail(res, 'That PIN is not right.', 403); return null; }
  await PrivateVault.updateOne({ owner: me }, { $set: { fails: 0 }, $unset: { lockedUntil: 1 } });
  return { v: slot, dataKey };
};

exports.enter = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const ok = await openWithPin(req, res, req.body?.pin);
  if (ok) res.json({ success: true, pass: vault.makePass(String(req.user._id), ok.v.version, ok.dataKey, PASS_MS) });
};

// PUT /api/my-money/pin  { current, pin } — set, change, or (empty pin) take off
exports.setPin = async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const me = String(req.user._id);
  const pin = req.body?.pin || '';
  if (pin && !PIN.test(pin)) return fail(res, 'Use 4 to 12 numbers for the PIN.');
  let v = await getVault(me);
  let dataKey;
  if (v.salt) {
    const ok = await openWithPin(req, res, req.body?.current);
    if (!ok) return undefined;
    ({ v, dataKey } = ok);
  } else dataKey = await vault.unwrapKey(me, v.key);
  if (!dataKey) return fail(res, 'Your private notes cannot be opened on this server.', 503);
  const salt = pin ? vault.newSalt() : undefined;
  const key = await vault.wrapKey(me, dataKey, pin || undefined, salt);
  const r = await PrivateVault.updateOne({ owner: me, key: v.key }, { $set: { key, version: v.version + 1, ...(salt ? { salt } : {}) }, ...(salt ? {} : { $unset: { salt: 1 } }) });
  if (!r.modifiedCount) return fail(res, 'The PIN was just changed somewhere else. Please refresh.', 409);
  return res.json({ success: true, pin: !!salt, pass: salt ? vault.makePass(me, v.version + 1, dataKey, PASS_MS) : null });
};

// DELETE /api/my-money  { confirm: 'DELETE' } — erase everything, also the way back in after a forgotten PIN
exports.erase = async (req, res) => {
  if (req.body?.confirm !== 'DELETE') return fail(res, 'Type DELETE to erase your private notes.');
  await exports.eraseFor(req.user._id);
  return res.json({ success: true });
};
exports.eraseFor = async (owner) => { await PrivateRecord.deleteMany({ owner }); await PrivateVault.deleteOne({ owner }); };

// For the person's own notification bell: payments due today or late. Nothing while a PIN is on.
exports.dueFor = async (owner) => {
  const me = String(owner);
  const v = await PrivateVault.findOne({ owner: me }).lean();
  const dataKey = v && !v.salt ? await vault.unwrapKey(me, v.key) : null;
  if (!dataKey) return [];
  const rows = await PrivateRecord.find({ owner: me, kind: 'schedule' }).lean();
  return rows.map((r) => ({ _id: r._id, ...vault.openRecord(dataKey, me, r._id, r.data) })).filter((s) => s.due && !s.done && s.due <= today());
};
