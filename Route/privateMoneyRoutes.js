const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const ctrl = require('../Controller/privateMoneyController');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// The team only, and always the signed-in person's own notes: no route takes another person's id
router.use(protect, authorize('admin', 'staff'));
router.post('/unlock', wrap(ctrl.enter));
router.put('/pin', wrap(ctrl.setPin));
router.delete('/', wrap(ctrl.erase));

router.use(wrap(ctrl.unlock));
router.get('/', wrap(ctrl.overview));
router.post('/entries', wrap(ctrl.addEntry));
router.put('/entries/:id', wrap(ctrl.editEntry));
router.delete('/entries/:id', wrap(ctrl.removeEntry));
router.post('/schedules', wrap(ctrl.addSchedule));
router.put('/schedules/:id', wrap(ctrl.editSchedule));
router.delete('/schedules/:id', wrap(ctrl.removeSchedule));
router.post('/schedules/:id/done', wrap(ctrl.done));

module.exports = router;
