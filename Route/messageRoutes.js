const express = require('express');
const router  = express.Router();
const ctrl    = require('../Controller/messageController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect);

// User
router.get('/conversation',              ctrl.getConversation);
router.get('/messages',                  ctrl.getMessages);
router.post('/messages',                 ctrl.sendMessage);
router.get('/poll',                      ctrl.pollUser);

// Admin
router.get('/admin/conversations',       authorize('admin'), ctrl.adminGetAllConversations);
router.get('/admin/:userId/messages',    authorize('admin'), ctrl.adminGetMessages);
router.post('/admin/:userId/send',       authorize('admin'), ctrl.adminSendMessage);
router.get('/admin/:userId/poll',        authorize('admin'), ctrl.adminPoll);

module.exports = router;