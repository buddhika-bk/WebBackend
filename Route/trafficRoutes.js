const express = require('express');
const router = express.Router();
const { protect, authorize, can } = require('../middleware/authMiddleware');
const ctrl = require('../Controller/trafficController');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// From the public website. Sent as plain text so a page that is closing can still send it.
const small = express.text({ type: 'text/plain', limit: '4kb' });
router.post('/hit', small, wrap(ctrl.hit));
router.post('/time', small, wrap(ctrl.time));

// Reports: admins, and roles an admin has given "traffic.view"
router.use(protect, authorize('admin', 'staff'), can('traffic.view'));
router.get('/report', wrap(ctrl.report));
router.get('/live', wrap(ctrl.live));

module.exports = router;
