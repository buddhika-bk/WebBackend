const Message      = require('../models/Message');
const Conversation = require('../models/Conversation');
const User         = require('../models/User');
const sendEmail    = require('../utils/sendEmail');
const emailTmpl    = require('../utils/emailTemplates');
const { toAttachment, sendAttachment, removeFiles } = require('../utils/privateUploads');

// The stored path never leaves the server
const clean = (m) => {
  const o = m.toObject ? m.toObject() : m;
  o.attachments = (o.attachments || []).map(({ stored, ...a }) => a);
  return o;
};
const preview = (text, files) => text || (files.length > 1 ? `📎 ${files.length} files`
  : files[0].kind === 'image' ? '📷 Photo' : `📎 ${files[0].name}`);
const readBody = (req, res) => {
  const files = (req.files || []).map(toAttachment('support'));
  const content = String(req.body?.content || '').trim();
  if (!content && !files.length) { res.status(400).json({ success: false, message: 'Write a message or attach a file.' }); return null; }
  if (content.length > 2000) { removeFiles(files); res.status(400).json({ success: false, message: 'Messages can be up to 2000 characters.' }); return null; }
  return { files, content };
};


const getOrCreate = async (userId, userType) => {
  let conv = await Conversation.findOne({ userId });
  if (!conv) conv = await Conversation.create({ userId, userType });
  return conv;
};

// ── USER: get own conversation ────────────────────────
exports.getConversation = async (req, res) => {
  try {
    const conv = await getOrCreate(req.user._id, req.user.userType);
    res.json({ success: true, conversation: conv });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── USER: get own messages ────────────────────────────
exports.getMessages = async (req, res) => {
  try {
    const conv = await getOrCreate(req.user._id, req.user.userType);
    const messages = await Message.find({ conversationId: conv._id })
      .sort({ createdAt: 1 }).limit(200)
      .populate('sender', 'email userType personalDetails businessDetails');

    await Message.updateMany(
      { conversationId: conv._id, senderType: 'admin', isRead: false },
      { isRead: true, readAt: new Date() }
    );
    await Conversation.findByIdAndUpdate(conv._id, { unreadByUser: 0 });

    res.json({ success: true, messages: messages.map(clean), serverTime: new Date() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── USER: send message ────────────────────────────────
exports.sendMessage = async (req, res) => {
  try {
    const body = readBody(req, res);
    if (!body) return;
    const { files, content } = body;

    const conv = await getOrCreate(req.user._id, req.user.userType);
    const msg  = await Message.create({
      conversationId: conv._id,
      sender:     req.user._id,
      senderType: 'user',
      content,
      attachments: files,
    });

    await Conversation.findByIdAndUpdate(conv._id, {
      lastMessage: { content: preview(content, files), createdAt: new Date(), senderType: 'user' },
      $inc: { unreadByAdmin: 1 }
    });

    const populated = await msg.populate('sender', 'email userType personalDetails businessDetails');
    res.status(201).json({ success: true, message: clean(populated) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── USER: poll new messages ───────────────────────────
exports.pollUser = async (req, res) => {
  try {
    const conv = await Conversation.findOne({ userId: req.user._id });
    if (!conv) return res.json({ success: true, messages: [], serverTime: new Date() });

    const since = req.query.since ? new Date(req.query.since) : new Date(Date.now() - 5000);
    const messages = await Message.find({
      conversationId: conv._id,
      createdAt: { $gt: since }
    }).sort({ createdAt: 1 }).populate('sender', 'email userType personalDetails businessDetails');

    res.json({ success: true, messages: messages.map(clean), serverTime: new Date() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: all conversations ──────────────────────────
exports.adminGetAllConversations = async (req, res) => {
  try {
    const convs = await Conversation.find()
      .populate('userId', 'email userType personalDetails businessDetails isActive')
      .sort({ updatedAt: -1 });
    res.json({ success: true, conversations: convs });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: get messages for a user ────────────────────
exports.adminGetMessages = async (req, res) => {
  try {
    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const conv = await getOrCreate(user._id, user.userType);
    const messages = await Message.find({ conversationId: conv._id })
      .sort({ createdAt: 1 }).limit(200)
      .populate('sender', 'email userType personalDetails businessDetails');

    await Message.updateMany(
      { conversationId: conv._id, senderType: 'user', isRead: false },
      { isRead: true, readAt: new Date() }
    );
    await Conversation.findByIdAndUpdate(conv._id, { unreadByAdmin: 0 });

    res.json({ success: true, messages: messages.map(clean), conversation: conv, serverTime: new Date() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: send message to user ───────────────────────
exports.adminSendMessage = async (req, res) => {
  try {
    const body = readBody(req, res);
    if (!body) return;
    const { files, content } = body;

    const targetUser = await User.findById(req.params.userId);
    if (!targetUser || !['personal', 'business'].includes(targetUser.userType)) { removeFiles(files); return res.status(404).json({ success: false, message: 'User not found' }); }

    const conv = await getOrCreate(targetUser._id, targetUser.userType);
    const msg  = await Message.create({
      conversationId: conv._id,
      sender:     req.user._id,
      senderType: 'admin',
      content,
      attachments: files,
    });

    await Conversation.findByIdAndUpdate(conv._id, {
      lastMessage: { content: preview(content, files), createdAt: new Date(), senderType: 'admin' },
      $inc: { unreadByUser: 1 }
    });

    // Email notification (non-blocking)
    if (targetUser.email) {
      const emailData = emailTmpl.newMessageNotification(targetUser, 'WebPoint Support');
      sendEmail({ email: targetUser.email, ...emailData }).catch(() => {});
    }

    const populated = await msg.populate('sender', 'email userType personalDetails businessDetails');
    res.status(201).json({ success: true, message: clean(populated) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: poll new messages for a user ──────────────
exports.adminPoll = async (req, res) => {
  try {
    const conv = await Conversation.findOne({ userId: req.params.userId });
    if (!conv) return res.json({ success: true, messages: [], serverTime: new Date() });

    const since = req.query.since ? new Date(req.query.since) : new Date(Date.now() - 5000);
    const messages = await Message.find({
      conversationId: conv._id,
      createdAt: { $gt: since }
    }).sort({ createdAt: 1 }).populate('sender', 'email userType personalDetails businessDetails');

    res.json({ success: true, messages: messages.map(clean), serverTime: new Date() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── Attachments: the customer of the conversation, or staff with messages.view ──
const fileFor = async (req, res, userId) => {
  const conv = await Conversation.findOne({ userId });
  const msg = conv && await Message.findOne({ _id: req.params.messageId, conversationId: conv._id });
  const att = msg?.attachments.id(req.params.fileId);
  if (!att) return res.status(404).json({ success: false, message: 'File not found' });
  sendAttachment(res, att, req.query.inline === '1');
};
const notFound = (res) => () => res.status(404).json({ success: false, message: 'File not found' });
exports.userFile = (req, res) => fileFor(req, res, req.user._id).catch(notFound(res));
exports.adminFile = (req, res) => fileFor(req, res, req.params.userId).catch(notFound(res));
