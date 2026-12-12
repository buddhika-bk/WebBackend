const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const { uploader } = require('../utils/privateUploads');
const ctrl = require('../Controller/teamChatController');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Team members only: admins and staff. Customers get 403.
router.use(protect, authorize('admin', 'staff'));
router.get('/people', wrap(ctrl.people));
router.get('/unread', wrap(ctrl.unread));
router.get('/conversations', wrap(ctrl.conversations));
router.post('/conversations', wrap(ctrl.start));
router.put('/conversations/:id', wrap(ctrl.updateGroup));
router.post('/conversations/:id/leave', wrap(ctrl.leave));
router.get('/conversations/:id/messages', wrap(ctrl.messages));
router.post('/conversations/:id/messages', uploader('team'), wrap(ctrl.send));
router.post('/conversations/:id/read', wrap(ctrl.read));
router.get('/files/:messageId/:fileId', wrap(ctrl.file));

module.exports = router;
