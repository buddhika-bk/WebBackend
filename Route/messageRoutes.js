const express = require('express');
const router  = express.Router();
const ctrl    = require('../Controller/messageController');
const { protect, authorize, can } = require('../middleware/authMiddleware');
const { uploader } = require('../utils/privateUploads');
const files = uploader('support');

router.use(protect);

// User
router.get('/conversation',              ctrl.getConversation);
router.get('/messages',                  ctrl.getMessages);
router.post('/messages',                 authorize('personal', 'business'), files, ctrl.sendMessage);
router.get('/files/:messageId/:fileId',   authorize('personal', 'business'), ctrl.userFile);
router.get('/poll',                      ctrl.pollUser);

// Admin
router.get('/admin/conversations',       authorize('admin', 'staff'), can('messages.view'), ctrl.adminGetAllConversations);
router.get('/admin/:userId/messages',    authorize('admin', 'staff'), can('messages.view'), ctrl.adminGetMessages);
router.post('/admin/:userId/send',       authorize('admin', 'staff'), can('messages.reply'), files, ctrl.adminSendMessage);
router.get('/admin/:userId/files/:messageId/:fileId', authorize('admin', 'staff'), can('messages.view'), ctrl.adminFile);
router.get('/admin/:userId/poll',        authorize('admin', 'staff'), can('messages.view'), ctrl.adminPoll);

module.exports = router;