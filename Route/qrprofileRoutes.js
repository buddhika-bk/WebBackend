const express = require('express');
const router = express.Router();
const {
  createQrProfile,
  getAllQrProfiles,
  getQrProfile,
  updateQrProfile,
  deleteQrProfile,
  getQrProfilesByUser,
  downloadQrCode
} = require('../Controller/qrprofileController');

// Middleware (you can add auth middleware here)
// const { protect, authorize } = require('../middleware/auth');

// Routes
router.post('/', createQrProfile);
router.get('/', getAllQrProfiles);
router.get('/user/:userId', getQrProfilesByUser);
router.get('/:id', getQrProfile);
router.put('/:id', updateQrProfile);
router.delete('/:id', deleteQrProfile);
router.get('/:id/download', downloadQrCode);

module.exports = router;