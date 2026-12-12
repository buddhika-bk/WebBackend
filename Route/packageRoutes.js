const express = require('express');
const router  = express.Router();
const ctrl    = require('../Controller/packageController');
const invoices = require('../Controller/invoiceController');
const progress = require('../Controller/progressController');
const { uploader } = require('../utils/privateUploads');
const { protect, authorize, can, projectAccess, projectManager } = require('../middleware/authMiddleware');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use(protect);

// User
router.get('/my',                       ctrl.getMyPackages);
router.get('/my/:id',                   ctrl.getMyPackage);
router.post('/my/:id/agree',            ctrl.uploadSignature, ctrl.respondAgreement);
router.post('/my/:id/pay-ref',          uploader('payment-slips'), wrap(invoices.submitPayment));
router.get('/my/:id/invoices/:invoiceId/slip', wrap(invoices.mySlip));

// Admin & staff. Every :id route checks role permission AND project membership.
const team = [authorize('admin', 'staff')];
const member = [...team, projectAccess];
router.get('/admin',                    ...team, can('packages.view'), ctrl.adminGetAll);
router.post('/admin',                   ...team, can('packages.manage'), ctrl.adminCreate);
router.get('/admin/:id',                ...member, can('packages.view'), ctrl.adminGetOne);
router.put('/admin/:id/progress',       ...member, can('packages.manage'), projectManager, ctrl.adminUpdateProgress);
router.post('/admin/:id/invoice',       ...member, can('invoices.manage'), projectManager, wrap(invoices.create));
router.post('/admin/:id/pay-confirm',   ...member, can('invoices.manage'), projectManager, wrap(invoices.confirm));
router.post('/admin/:id/pay-reject',    ...member, can('invoices.manage'), projectManager, wrap(invoices.reject));
router.get('/admin/:id/invoices/:invoiceId/slip', ...member, can('invoices.view'), wrap(invoices.teamSlip));
router.post('/admin/:id/agreement',     ...member, can('agreements.manage'), projectManager, ctrl.uploadAgreement, ctrl.adminAddAgreement);
router.put('/admin/:id/hold',           ...member, can('packages.manage'), projectManager, ctrl.adminUpdateHold);

// Progress review: developer/designer submits → supervisor verifies → PM approves → client sees it
router.get('/admin/:id/progress-updates',                 ...member, can('packages.view'), wrap(progress.list));
router.post('/admin/:id/progress-updates',                ...member, can('progress.submit'), uploader('progress'), wrap(progress.submit));
router.post('/admin/:id/progress-updates/:uid/review',    ...member, can('packages.view'), wrap(progress.review));
router.get('/admin/:id/progress-updates/:uid/files/:fid', ...member, can('packages.view'), wrap(progress.file));

// Project team & audit trail: admin, or this project's PM
router.post('/admin/:id/members',          ...member, can('members.manage'), projectManager, ctrl.adminAddMember);
router.delete('/admin/:id/members/:userId', ...member, can('members.manage'), projectManager, ctrl.adminRemoveMember);
router.get('/admin/:id/audit',             ...member, can('members.manage'), projectManager, ctrl.adminAudit);

// Removing a project is admin only
router.delete('/admin/:id',             authorize('admin'), ctrl.adminDelete);

module.exports = router;
