const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const { uploader } = require('../utils/privateUploads');
const ctrl = require('../Controller/diaryController');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Company team only (admins and staff) — customers never reach the diary
router.use(protect, authorize('admin', 'staff'));
router.get('/me', wrap(ctrl.mine));
router.get('/team', wrap(ctrl.team));
router.post('/', uploader('diary'), wrap(ctrl.save));
router.delete('/:id', wrap(ctrl.remove));
router.get('/:id/files/:fid', wrap(ctrl.file));

module.exports = router;
