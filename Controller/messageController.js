const Message      = require('../models/Message');
const Conversation = require('../models/Conversation');
const User         = require('../models/User');
const sendEmail    = require('../utils/sendEmail');
const emailTmpl    = require('../utils/emailTemplates');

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

    res.json({ success: true, messages, serverTime: new Date() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── USER: send message ────────────────────────────────
exports.sendMessage = async (req, res) => {
  try {
    const { content } = req.body;
    if (!content?.trim()) return res.status(400).json({ success: false, message: 'Content required' });

    const conv = await getOrCreate(req.user._id, req.user.userType);
    const msg  = await Message.create({
      conversationId: conv._id,
      sender:     req.user._id,
      senderType: 'user',
      content:    content.trim()
    });

    await Conversation.findByIdAndUpdate(conv._id, {
      lastMessage: { content: content.trim(), createdAt: new Date(), senderType: 'user' },
      $inc: { unreadByAdmin: 1 }
    });

    const populated = await msg.populate('sender', 'email userType personalDetails businessDetails');
    res.status(201).json({ success: true, message: populated });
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

    res.json({ success: true, messages, serverTime: new Date() });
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

    res.json({ success: true, messages, conversation: conv, serverTime: new Date() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};

// ── ADMIN: send message to user ───────────────────────
exports.adminSendMessage = async (req, res) => {
  try {
    const { content } = req.body;
    if (!content?.trim()) return res.status(400).json({ success: false, message: 'Content required' });

    const targetUser = await User.findById(req.params.userId);
    if (!targetUser) return res.status(404).json({ success: false, message: 'User not found' });

    const conv = await getOrCreate(targetUser._id, targetUser.userType);
    const msg  = await Message.create({
      conversationId: conv._id,
      sender:     req.user._id,
      senderType: 'admin',
      content:    content.trim()
    });

    await Conversation.findByIdAndUpdate(conv._id, {
      lastMessage: { content: content.trim(), createdAt: new Date(), senderType: 'admin' },
      $inc: { unreadByUser: 1 }
    });

    // Email notification (non-blocking)
    if (targetUser.email) {
      const emailData = emailTmpl.newMessageNotification(targetUser, 'WebPoint Support');
      sendEmail({ email: targetUser.email, ...emailData }).catch(() => {});
    }

    const populated = await msg.populate('sender', 'email userType personalDetails businessDetails');
    res.status(201).json({ success: true, message: populated });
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

    res.json({ success: true, messages, serverTime: new Date() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
};