const express = require('express');
const router = express.Router();
const {
  registerUser,
  loginUser,
  getMe,
  updateProfile,
  updatePassword,
  forgotPassword,
  resetPassword,
  verifyEmail,
  getAllUsers,
  getUserById,
  updateUser,
  deleteUser,
  getUserStats,
  adminCreateUser, adminSetPassword, uploadAvatar, removeAvatar
} = require('../Controller/userController');
const { protect, authorize, can } = require('../middleware/authMiddleware');

// Public routes
router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/forgot-password', forgotPassword);
router.put('/reset-password/:resetToken', resetPassword);
router.get('/verify-email/:token', verifyEmail);

// Private routes (require authentication)
router.use(protect);

router.get('/me', getMe);
router.put('/profile', updateProfile);
router.put('/me/avatar', uploadAvatar);
router.delete('/me/avatar', removeAvatar);
router.put('/password', updatePassword);

// Admin only routes
router.use(authorize('admin', 'staff'));

router.get('/', can('users.view'), getAllUsers);
router.post('/', authorize('admin'), adminCreateUser);
router.get('/stats/dashboard', can('users.view'), getUserStats);
router.get('/:id', can('users.view'), getUserById);
router.put('/:id/password', authorize('admin'), adminSetPassword);
router.put('/:id', can('users.manage'), updateUser);
router.delete('/:id', can('users.manage'), deleteUser);

module.exports = router;