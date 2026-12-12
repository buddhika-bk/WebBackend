const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const client = require('../Controller/notificationController');
const staff = require('../Controller/staffNotificationController');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const isTeam = (req) => ['admin', 'staff'].includes(req.user.userType);

// One endpoint for everyone; the feed is built for the signed-in person's role
router.use(protect);
router.get('/', wrap((req, res) => (isTeam(req) ? staff.list(req, res) : client.list(req, res))));
router.post('/read-all', wrap(client.readAll));

module.exports = router;
