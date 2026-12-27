const express = require('express');
const router = express.Router();
const { protect, authorize, accountsAccess } = require('../middleware/authMiddleware');
const ctrl = require('../Controller/accountsController');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use(protect, authorize('admin', 'staff'));
// Everyone on the team: only the payments made to themselves
router.get('/my-payments', wrap(ctrl.mine));
router.post('/my-payments/:id/answer', wrap(ctrl.answer));

// Everything below: admin, General Manager and Project Manager only
router.use(accountsAccess, wrap(ctrl.ready));
router.get('/summary', wrap(ctrl.summary));
router.get('/options', wrap(ctrl.options));
router.get('/entries', wrap(ctrl.entries));
router.post('/entries', wrap(ctrl.record));
router.post('/entries/:id/void', wrap(ctrl.voidEntry));
router.get('/projects/:id', wrap(ctrl.project));
router.get('/chart', wrap(ctrl.chart));
router.post('/chart', wrap(ctrl.addAccount));
router.put('/chart/:id', wrap(ctrl.editAccount));

module.exports = router;
