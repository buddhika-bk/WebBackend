const User = require('../models/User');
const { TeamConversation, TeamMessage } = require('../models/TeamChat');
const { toAttachment, sendAttachment, removeFiles } = require('../utils/privateUploads');

const fail = (res, code, message) => res.status(code).json({ success: false, message });
const PERSON = 'email userType staffRole staffDetails isActive profile.avatar';
const personOut = (u) => u && ({
  _id: u._id, email: u.email, type: u.userType, role: u.staffRole,
  name: u.staffDetails?.fullName || (u.userType === 'admin' ? `${u.email.split('@')[0]} (Admin)` : u.email),
  jobTitle: u.staffDetails?.jobTitle, avatar: u.profile?.avatar, active: u.isActive !== false,
});
const teamUser = (id) => User.findOne({ _id: id, userType: { $in: ['admin', 'staff'] }, isActive: true });

const loadMine = async (req, id) => TeamConversation.findOne({ _id: id, members: req.user._id });

const convOut = async (c, me) => {
  const read = c.reads?.find((r) => String(r.user) === String(me))?.at || new Date(0);
  const unread = c.lastMessage?.at && c.lastMessage.at > read
    ? await TeamMessage.countDocuments({ conversation: c._id, createdAt: { $gt: read }, sender: { $ne: me } })
    : 0;
  return {
    _id: c._id, type: c.type, name: c.name, createdBy: c.createdBy,
    members: (c.members || []).map(personOut),
    lastMessage: c.lastMessage, unread, updatedAt: c.updatedAt,
  };
};

// GET /api/team-chat/people — everyone who can be messaged
exports.people = async (req, res) => {
  const people = await User.find({ userType: { $in: ['admin', 'staff'] }, isActive: true, _id: { $ne: req.user._id } }).select(PERSON).lean();
  res.json({ success: true, people: people.map(personOut).sort((a, b) => a.name.localeCompare(b.name)) });
};

// GET /api/team-chat/conversations
exports.conversations = async (req, res) => {
  const list = await TeamConversation.find({ members: req.user._id }).populate('members', PERSON).sort({ 'lastMessage.at': -1, updatedAt: -1 }).limit(200);
  res.json({ success: true, conversations: await Promise.all(list.map((c) => convOut(c, req.user._id))) });
};

// POST /api/team-chat/conversations  { type: 'direct', user } | { type: 'group', name, members[] }
exports.start = async (req, res) => {
  const me = req.user._id;
  if (req.body.type === 'direct') {
    const other = await teamUser(req.body.user);
    if (!other || String(other._id) === String(me)) return fail(res, 400, 'Choose a team member.');
    const directKey = [String(me), String(other._id)].sort().join(':');
    let c = await TeamConversation.findOne({ directKey });
    if (!c) c = await TeamConversation.create({ type: 'direct', members: [me, other._id], directKey, createdBy: me });
    await c.populate('members', PERSON);
    return res.status(201).json({ success: true, conversation: await convOut(c, me) });
  }
  if (req.body.type === 'group') {
    const name = String(req.body.name || '').trim();
    if (!name) return fail(res, 400, 'Give the group a name.');
    const ids = [...new Set((req.body.members || []).map(String))].filter((id) => id !== String(me));
    const valid = await User.find({ _id: { $in: ids }, userType: { $in: ['admin', 'staff'] }, isActive: true }).select('_id');
    if (!valid.length) return fail(res, 400, 'Add at least one team member.');
    const c = await TeamConversation.create({ type: 'group', name, members: [me, ...valid.map((v) => v._id)], createdBy: me,
      lastMessage: { text: `${req.user.staffDetails?.fullName || req.user.email} created the group`, at: new Date(), sender: me } });
    await TeamMessage.create({ conversation: c._id, sender: me, system: true, text: `created the group “${name}”` });
    await c.populate('members', PERSON);
    return res.status(201).json({ success: true, conversation: await convOut(c, me) });
  }
  fail(res, 400, 'Unknown conversation type.');
};

// PUT /api/team-chat/conversations/:id  { name?, add?[] }   (groups; any member)
exports.updateGroup = async (req, res) => {
  const c = await loadMine(req, req.params.id);
  if (!c || c.type !== 'group') return fail(res, 404, 'Group not found.');
  const notes = [];
  if (req.body.name && String(req.body.name).trim() !== c.name) { c.name = String(req.body.name).trim().slice(0, 60); notes.push(`renamed the group to “${c.name}”`); }
  if (Array.isArray(req.body.add) && req.body.add.length) {
    const add = await User.find({ _id: { $in: req.body.add }, userType: { $in: ['admin', 'staff'] }, isActive: true }).select('_id staffDetails email');
    const fresh = add.filter((u) => !c.members.some((m) => String(m) === String(u._id)));
    fresh.forEach((u) => c.members.push(u._id));
    if (fresh.length) notes.push(`added ${fresh.map((u) => u.staffDetails?.fullName || u.email).join(', ')}`);
  }
  await c.save();
  for (const text of notes) await TeamMessage.create({ conversation: c._id, sender: req.user._id, system: true, text });
  await c.populate('members', PERSON);
  res.json({ success: true, conversation: await convOut(c, req.user._id) });
};

// POST /api/team-chat/conversations/:id/leave  (groups)
exports.leave = async (req, res) => {
  const c = await loadMine(req, req.params.id);
  if (!c || c.type !== 'group') return fail(res, 404, 'Group not found.');
  c.members = c.members.filter((m) => String(m) !== String(req.user._id));
  await c.save();
  await TeamMessage.create({ conversation: c._id, sender: req.user._id, system: true, text: 'left the group' });
  res.json({ success: true });
};

// GET /api/team-chat/conversations/:id/messages?after=ISO&before=ISO
exports.messages = async (req, res) => {
  const c = await loadMine(req, req.params.id);
  if (!c) return fail(res, 404, 'Conversation not found.');
  const q = { conversation: c._id };
  if (req.query.after) q.createdAt = { $gt: new Date(req.query.after) };
  else if (req.query.before) q.createdAt = { $lt: new Date(req.query.before) };
  const msgs = await TeamMessage.find(q).sort({ createdAt: req.query.after ? 1 : -1 }).limit(req.query.after ? 200 : 50).populate('sender', PERSON).lean();
  const ordered = req.query.after ? msgs : msgs.reverse();
  res.json({ success: true, messages: ordered.map((m) => ({ ...m, sender: personOut(m.sender) })), hasMore: !req.query.after && msgs.length === 50 });
};

// POST /api/team-chat/conversations/:id/messages  (multipart: text, files[])
exports.send = async (req, res) => {
  const files = (req.files || []).map(toAttachment('team'));
  const c = await loadMine(req, req.params.id);
  if (!c) { removeFiles(files); return fail(res, 404, 'Conversation not found.'); }
  const text = String(req.body.text || '').trim();
  if (!text && !files.length) return fail(res, 400, 'Write a message or attach a file.');
  const msg = await TeamMessage.create({ conversation: c._id, sender: req.user._id, text, attachments: files });
  const preview = text || (files.length === 1 ? `📎 ${files[0].name}` : `📎 ${files.length} files`);
  c.lastMessage = { text: preview.slice(0, 140), at: msg.createdAt, sender: req.user._id };
  const r = c.reads.find((x) => String(x.user) === String(req.user._id));
  if (r) r.at = msg.createdAt; else c.reads.push({ user: req.user._id, at: msg.createdAt });
  await c.save();
  await msg.populate('sender', PERSON);
  res.status(201).json({ success: true, message: { ...msg.toObject(), sender: personOut(msg.sender) } });
};

// POST /api/team-chat/conversations/:id/read
exports.read = async (req, res) => {
  const c = await loadMine(req, req.params.id);
  if (!c) return fail(res, 404, 'Conversation not found.');
  const now = new Date();
  const r = c.reads.find((x) => String(x.user) === String(req.user._id));
  if (r) r.at = now; else c.reads.push({ user: req.user._id, at: now });
  await c.save();
  res.json({ success: true });
};

// GET /api/team-chat/files/:messageId/:fileId — only members of the conversation
exports.file = async (req, res) => {
  const msg = await TeamMessage.findById(req.params.messageId);
  if (!msg) return fail(res, 404, 'File not found');
  const c = await loadMine(req, msg.conversation);
  const att = c && msg.attachments.id(req.params.fileId);
  if (!att) return fail(res, 404, 'File not found');
  sendAttachment(res, att, req.query.inline === '1');
};

// GET /api/team-chat/unread — total for the sidebar badge
exports.unread = async (req, res) => {
  const list = await TeamConversation.find({ members: req.user._id, 'lastMessage.at': { $exists: true } }).select('reads lastMessage');
  let total = 0;
  for (const c of list) {
    const read = c.reads?.find((r) => String(r.user) === String(req.user._id))?.at || new Date(0);
    if (c.lastMessage.at > read && String(c.lastMessage.sender) !== String(req.user._id)) total += 1;
  }
  res.json({ success: true, unread: total });
};
