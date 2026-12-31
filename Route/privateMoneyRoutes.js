const express = require('express');
const router = express.Router();
const notes = express.Router();
const { protect, authorize } = require('../middleware/authMiddleware');
const ctrl = require('../Controller/privateMoneyController');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Free for every account, and always the signed-in person's own notes: no route takes another person's id
notes.post('/unlock', wrap(ctrl.enter));
notes.put('/pin', wrap(ctrl.setPin));
notes.delete('/', wrap(ctrl.erase));

notes.use(wrap(ctrl.unlock));
notes.get('/', wrap(ctrl.overview));
notes.post('/entries', wrap(ctrl.addEntry));
notes.put('/entries/:id', wrap(ctrl.editEntry));
notes.delete('/entries/:id', wrap(ctrl.removeEntry));
notes.post('/schedules', wrap(ctrl.addSchedule));
notes.put('/schedules/:id', wrap(ctrl.editSchedule));
notes.delete('/schedules/:id', wrap(ctrl.removeSchedule));
notes.post('/schedules/:id/done', wrap(ctrl.done));
notes.get('/entries', wrap(ctrl.allEntries));
notes.put('/budgets', wrap(ctrl.setBudget));
notes.post('/goals', wrap(ctrl.addGoal));
notes.put('/goals/:id', wrap(ctrl.editGoal));
notes.delete('/goals/:id', wrap(ctrl.removeGoal));
notes.post('/goals/:id/move', wrap(ctrl.moveGoal));
notes.post('/debts', wrap(ctrl.addDebt));
notes.put('/debts/:id', wrap(ctrl.editDebt));
notes.delete('/debts/:id', wrap(ctrl.removeDebt));
notes.post('/debts/:id/pay', wrap(ctrl.payDebt));

router.use(protect, authorize('personal', 'business', 'admin', 'staff'), notes);

module.exports = router;
module.exports.notes = notes; // no login check of its own: Tango investors reach it through their own login (tangoRoutes)
