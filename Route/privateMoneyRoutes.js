const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const ctrl = require('../Controller/privateMoneyController');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Free for every account, and always the signed-in person's own notes: no route takes another person's id
router.use(protect, authorize('personal', 'business', 'admin', 'staff'));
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
router.get('/entries', wrap(ctrl.allEntries));
router.put('/budgets', wrap(ctrl.setBudget));
router.post('/goals', wrap(ctrl.addGoal));
router.put('/goals/:id', wrap(ctrl.editGoal));
router.delete('/goals/:id', wrap(ctrl.removeGoal));
router.post('/goals/:id/move', wrap(ctrl.moveGoal));
router.post('/debts', wrap(ctrl.addDebt));
router.put('/debts/:id', wrap(ctrl.editDebt));
router.delete('/debts/:id', wrap(ctrl.removeDebt));
router.post('/debts/:id/pay', wrap(ctrl.payDebt));

module.exports = router;
