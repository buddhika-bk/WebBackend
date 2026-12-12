const express = require('express');
const router = express.Router();
const { protect, authorize, can } = require('../middleware/authMiddleware');
const ctrl = require('../Controller/staffController');

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use(protect);
router.get('/me', authorize('admin', 'staff'), wrap(ctrl.me));
router.get('/directory', authorize('admin', 'staff'), can('members.manage'), wrap(ctrl.directory));

// Everything below: admins only
router.use(authorize('admin'));
router.get('/permissions', ctrl.permissionCatalog);
router.get('/audit', wrap(ctrl.teamAudit));
router.get('/roles', wrap(ctrl.listRoles));
router.post('/roles', wrap(ctrl.createRole));
router.put('/roles/:key', wrap(ctrl.updateRole));
router.delete('/roles/:key', wrap(ctrl.deleteRole));
router.get('/', wrap(ctrl.listStaff));
router.post('/', wrap(ctrl.createStaff));
router.put('/:id', wrap(ctrl.updateStaff));
router.delete('/:id', wrap(ctrl.deleteStaff));

module.exports = router;
