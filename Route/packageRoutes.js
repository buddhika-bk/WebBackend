const express = require('express');
const router  = express.Router();
const ctrl    = require('../Controller/packageController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect);

// User
router.get('/my',                       ctrl.getMyPackages);
router.get('/my/:id',                   ctrl.getMyPackage);
router.post('/my/:id/agree',            ctrl.uploadSignature, ctrl.respondAgreement);
router.post('/my/:id/pay-ref',          ctrl.submitPaymentRef);

// Admin
router.get('/admin',                    authorize('admin'), ctrl.adminGetAll);
router.get('/admin/:id',                authorize('admin'), ctrl.adminGetOne);
router.post('/admin',                   authorize('admin'), ctrl.adminCreate);
router.put('/admin/:id/progress',       authorize('admin'), ctrl.adminUpdateProgress);
router.post('/admin/:id/invoice',       authorize('admin'), ctrl.adminAddInvoice);
router.post('/admin/:id/pay-confirm',   authorize('admin'), ctrl.adminConfirmPayment);
router.post('/admin/:id/agreement',     authorize('admin'), ctrl.uploadAgreement, ctrl.adminAddAgreement);
router.put('/admin/:id/hold',           authorize('admin'), ctrl.adminUpdateHold);
router.delete('/admin/:id',             authorize('admin'), ctrl.adminDelete);

module.exports = router;