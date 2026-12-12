const express = require('express');
const router = express.Router();
const { protect, authorize, can } = require('../middleware/authMiddleware');
const ctrl = require('../Controller/serviceOrderController');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(protect);

// customers
router.post('/', authorize('personal', 'business'), wrap(ctrl.create));
router.get('/my', authorize('personal', 'business'), wrap(ctrl.my));
router.get('/my/:id', authorize('personal', 'business'), wrap(ctrl.myOne));

// team
router.get('/admin', authorize('admin', 'staff'), can('orders.view'), wrap(ctrl.adminList));
router.patch('/admin/:id', authorize('admin', 'staff'), can('orders.manage'), wrap(ctrl.adminUpdate));

module.exports = router;
