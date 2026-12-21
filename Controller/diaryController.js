// Daily work diary for the company team (admins and staff, never customers).
// Everyone writes their own; admins and roles with "diary.viewAll" (e.g. General Manager) read everyone's.
const DiaryEntry = require('../models/DiaryEntry');
const User = require('../models/User');
const StaffRole = require('../models/StaffRole');
const { permissionsFor } = require('../middleware/authMiddleware');
const { toAttachment, sendAttachment, removeFiles, MAX_FILES } = require('../utils/privateUploads');

const EDIT_DAYS = 3; // you can fill in or fix the last few days, not older ones
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const fail = (res, code, message) => res.status(code).json({ success: false, message });

// Calendar day in Sri Lanka, so "today" matches the office no matter where the server runs
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const canEditDay = (day) => DAY.test(day) && day <= today() && day >= addDays(today(), -EDIT_DAYS);

const canViewAll = async (user) => user.userType === 'admin' || (await permissionsFor(user)).includes('diary.viewAll');

const person = (u, roles = {}) => u && ({
  _id: u._id,
  name: u.staffDetails?.fullName || (u.userType === 'admin' ? `${u.email.split('@')[0]} (Admin)` : u.email),
  email: u.email,
  type: u.userType,
  role: u.userType === 'admin' ? 'Admin' : roles[u.staffRole]?.name || u.staffRole || 'Staff',
  roleColor: u.userType === 'admin' ? '#ff375f' : roles[u.staffRole]?.color || '#5e5ce6',
  jobTitle: u.staffDetails?.jobTitle || '',
  avatar: u.profile?.avatar,
});
const roleMap = async () => Object.fromEntries((await StaffRole.find().select('key name color').lean()).map((r) => [r.key, r]));

const shape = (e, roles) => {
  const o = e.toJSON ? e.toJSON() : e;
  return {
    _id: o._id, date: o.date, tasks: o.tasks, summary: o.summary, blockers: o.blockers, tomorrow: o.tomorrow, mood: o.mood,
    totalHours: Math.round((o.tasks || []).reduce((s, t) => s + (t.hours || 0), 0) * 100) / 100,
    attachments: (o.attachments || []).map((a) => ({ _id: a._id, name: a.name, size: a.size, kind: a.kind })),
    createdAt: o.createdAt, updatedAt: o.updatedAt,
    editable: undefined,
    user: o.user && o.user.email ? person(o.user, roles) : o.user,
  };
};

// Read and check the form fields (multipart: tasks is JSON text)
function readBody(body) {
  let tasks = body.tasks;
  if (typeof tasks === 'string') { try { tasks = JSON.parse(tasks); } catch { return { error: 'Tasks could not be read. Please try again.' }; } }
  if (!Array.isArray(tasks)) return { error: 'Add at least one task you worked on.' };
  tasks = tasks.map((t) => ({
    text: String(t?.text || '').trim().slice(0, 300),
    project: String(t?.project || '').trim().slice(0, 80),
    hours: Math.min(24, Math.max(0, Math.round((Number(t?.hours) || 0) * 4) / 4)),
    status: ['done', 'in-progress', 'blocked'].includes(t?.status) ? t.status : 'done',
  })).filter((t) => t.text);
  if (!tasks.length) return { error: 'Add at least one task you worked on.' };
  if (tasks.length > 20) return { error: 'You can add up to 20 tasks a day.' };
  if (tasks.reduce((s, t) => s + t.hours, 0) > 24) return { error: 'Total hours for a day cannot be more than 24.' };
  return {
    tasks,
    summary: String(body.summary || '').trim().slice(0, 2000),
    blockers: String(body.blockers || '').trim().slice(0, 1000),
    tomorrow: String(body.tomorrow || '').trim().slice(0, 1000),
    mood: ['great', 'good', 'okay', 'tough'].includes(body.mood) ? body.mood : '',
  };
}

// GET /api/diary/me?from=&to= — my own entries (default: last 30 days)
exports.mine = async (req, res) => {
  const to = DAY.test(req.query.to) ? req.query.to : today();
  const from = DAY.test(req.query.from) ? req.query.from : addDays(to, -30);
  const entries = await DiaryEntry.find({ user: req.user._id, date: { $gte: from, $lte: to } }).sort({ date: -1 });
  res.json({
    success: true, today: today(), editDays: EDIT_DAYS, canViewAll: await canViewAll(req.user),
    entries: entries.map((e) => ({ ...shape(e), editable: canEditDay(e.date) })),
  });
};

// POST /api/diary  (multipart: date, tasks JSON, summary, blockers, tomorrow, mood, removeFiles JSON, files[])
// Creates or updates my entry for that day.
exports.save = async (req, res) => {
  const files = req.files || [];
  const cleanup = () => removeFiles(files.map(toAttachment('diary')));
  const date = DAY.test(req.body.date) ? req.body.date : today();
  if (!canEditDay(date)) { cleanup(); return fail(res, 400, `You can only fill in today or the last ${EDIT_DAYS} days.`); }
  const data = readBody(req.body);
  if (data.error) { cleanup(); return fail(res, 400, data.error); }

  let entry = await DiaryEntry.findOne({ user: req.user._id, date });
  let remove = [];
  try { remove = JSON.parse(req.body.removeFiles || '[]'); } catch { remove = []; }
  const kept = (entry?.attachments || []).filter((a) => !remove.includes(String(a._id)));
  const dropped = (entry?.attachments || []).filter((a) => remove.includes(String(a._id)));
  if (kept.length + files.length > MAX_FILES) { cleanup(); return fail(res, 400, `A diary entry can have up to ${MAX_FILES} files.`); }

  const isNew = !entry;
  if (!entry) entry = new DiaryEntry({ user: req.user._id, date });
  Object.assign(entry, data);
  entry.attachments = [...kept, ...files.map(toAttachment('diary'))];
  try {
    await entry.save();
  } catch (e) {
    cleanup();
    if (e.code === 11000) return fail(res, 409, 'You already have an entry for this day. Refresh and edit it.');
    return fail(res, 400, e.errors ? Object.values(e.errors)[0].message : 'Could not save your diary.');
  }
  removeFiles(dropped);
  res.status(isNew ? 201 : 200).json({ success: true, entry: { ...shape(entry), editable: true } });
};

// DELETE /api/diary/:id — remove my own entry (only while it is still editable)
exports.remove = async (req, res) => {
  const entry = await DiaryEntry.findOne({ _id: req.params.id, user: req.user._id });
  if (!entry) return fail(res, 404, 'Diary entry not found');
  if (!canEditDay(entry.date)) return fail(res, 400, 'Older entries cannot be deleted.');
  await entry.deleteOne();
  removeFiles(entry.attachments);
  res.json({ success: true });
};

// GET /api/diary/team?date=YYYY-MM-DD           → everyone's entry for one day + who hasn't written yet
// GET /api/diary/team?user=ID&from=&to=          → one person's diary history
exports.team = async (req, res) => {
  if (!(await canViewAll(req.user))) return fail(res, 403, 'Your role does not have access to the team diary.');
  const roles = await roleMap();
  const team = await User.find({ userType: { $in: ['admin', 'staff'] }, isActive: true })
    .select('email userType staffRole staffDetails profile.avatar').sort({ userType: 1, 'staffDetails.fullName': 1 }).lean();

  if (req.query.user) {
    const u = team.find((t) => String(t._id) === String(req.query.user))
      || await User.findOne({ _id: req.query.user, userType: { $in: ['admin', 'staff'] } }).select('email userType staffRole staffDetails profile.avatar').lean().catch(() => null);
    if (!u) return fail(res, 404, 'Team member not found');
    const to = DAY.test(req.query.to) ? req.query.to : today();
    let from = DAY.test(req.query.from) ? req.query.from : addDays(to, -30);
    if (from < addDays(to, -92)) from = addDays(to, -92);
    const entries = await DiaryEntry.find({ user: u._id, date: { $gte: from, $lte: to } }).sort({ date: -1 }).populate('user', 'email userType staffRole staffDetails profile.avatar');
    return res.json({ success: true, today: today(), person: person(u, roles), from, to, entries: entries.map((e) => shape(e, roles)) });
  }

  const date = DAY.test(req.query.date) ? req.query.date : today();
  const entries = await DiaryEntry.find({ date }).populate('user', 'email userType staffRole staffDetails profile.avatar').sort({ updatedAt: -1 });
  const wrote = new Set(entries.map((e) => String(e.user?._id)));
  const list = entries.filter((e) => e.user).map((e) => shape(e, roles));
  res.json({
    success: true,
    today: today(),
    date,
    entries: list,
    missing: team.filter((u) => !wrote.has(String(u._id))).map((u) => person(u, roles)),
    stats: {
      team: team.length,
      submitted: list.length,
      hours: Math.round(list.reduce((s, e) => s + e.totalHours, 0) * 100) / 100,
      blocked: list.filter((e) => e.blockers || e.tasks.some((t) => t.status === 'blocked')).length,
    },
  });
};

// GET /api/diary/:id/files/:fid — the owner, or anyone who can read the team diary
exports.file = async (req, res) => {
  const entry = await DiaryEntry.findById(req.params.id).catch(() => null);
  if (!entry) return fail(res, 404, 'File not found');
  const mine = String(entry.user) === String(req.user._id);
  if (!mine && !(await canViewAll(req.user))) return fail(res, 404, 'File not found');
  const att = entry.attachments.id(req.params.fid);
  if (!att) return fail(res, 404, 'File not found');
  sendAttachment(res, att, req.query.inline === '1');
};

exports._today = today;
