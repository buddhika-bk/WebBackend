const express = require('express');
const router = express.Router();
const ctrl = require('../Controller/orderController');
const { protect, authorize, can } = require('../middleware/authMiddleware');

// Public
router.get('/catalog', ctrl.getCatalog);

// Customer
router.post('/', protect, ctrl.createOrder);
router.get('/my', protect, ctrl.getMyOrders);
router.post('/:id/change-plan', protect, ctrl.changePlan);

// Admin
router.get('/admin', protect, authorize('admin', 'staff'), can('orders.view'), ctrl.adminList);
router.get('/admin/stats', protect, authorize('admin', 'staff'), can('orders.view'), ctrl.adminStats);
router.patch('/admin/:id', protect, authorize('admin', 'staff'), can('orders.manage'), ctrl.adminUpdate);

module.exports = router;
