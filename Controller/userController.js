const User = require('../models/User');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { audit } = require('../utils/audit');

// Generate JWT Token
const generateToken = (id) => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not defined in environment variables');
  }
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || '30d'
  });
};

// @desc    Register a new user
// @route   POST /api/users/register
// @access  Public
exports.registerUser = async (req, res) => {
  try {
    const { email, password, userType, personalDetails, businessDetails } = req.body;

    // Validate input
    if (!email || !password || !userType) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email, password and user type'
      });
    }

    // Check if user already exists
    const userExists = await User.findOne({ email });
    if (userExists) {
      return res.status(400).json({
        success: false,
        message: 'User already exists with this email'
      });
    }

    // Validate user type specific data
    if (userType === 'personal') {
      if (!personalDetails?.firstName || !personalDetails?.lastName) {
        return res.status(400).json({
          success: false,
          message: 'First name and last name are required for personal users'
        });
      }
    } else if (userType === 'business') {
      if (!businessDetails?.companyName || !businessDetails?.contactPerson) {
        return res.status(400).json({
          success: false,
          message: 'Company name and contact person are required for business users'
        });
      }
    } else {
      // Public sign-up is for customers only. Admins are seeded; staff are registered by an admin.
      return res.status(400).json({
        success: false,
        message: 'Invalid user type. Must be personal or business'
      });
    }

    // Generate verification token
    const emailVerificationToken = crypto.randomBytes(32).toString('hex');

    // Create user
    const user = await User.create({
      email,
      password,
      userType,
      personalDetails: userType === 'personal' ? personalDetails : {},
      businessDetails: userType === 'business' ? businessDetails : {},
      emailVerificationToken,
      isEmailVerified: true // Auto-verify for development
    });

    const token = generateToken(user._id);

    res.status(201).json({
      success: true,
      token,
      user: {
        id: user._id,
        email: user.email,
        userType: user.userType,
        isEmailVerified: user.isEmailVerified,
        profile: user.profile,
        personalDetails: user.personalDetails,
        businessDetails: user.businessDetails,
        staffRole: user.staffRole,
        staffDetails: user.staffDetails
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Login user
// @route   POST /api/users/login
// @access  Public
exports.loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate email & password
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      });
    }

    // Check for user
    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    // Check if user is active
    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Your account has been deactivated. Please contact support.'
      });
    }

    // Check password
    const isPasswordMatch = await user.matchPassword(password);
    if (!isPasswordMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    // Separate sign-in portals: the admin page only accepts admins, the staff page only staff
    const PORTALS = {
      admin: { types: ['admin'], message: 'This sign-in is for administrators only. Staff members please use the staff sign-in.' },
      staff: { types: ['staff'], message: 'This sign-in is for WebPoint staff only.' },
    };
    const portal = PORTALS[req.body.portal];
    if (portal && !portal.types.includes(user.userType)) {
      return res.status(403).json({ success: false, code: 'WRONG_PORTAL', message: portal.message });
    }

    // Update last login
    user.lastLogin = Date.now();
    await user.save();

    const token = generateToken(user._id);

    res.status(200).json({
      success: true,
      token,
      user: {
        id: user._id,
        email: user.email,
        userType: user.userType,
        isEmailVerified: user.isEmailVerified,
        isActive: user.isActive,
        profile: user.profile,
        personalDetails: user.personalDetails,
        businessDetails: user.businessDetails,
        staffRole: user.staffRole,
        staffDetails: user.staffDetails
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Get current logged in user
// @route   GET /api/users/me
// @access  Private
exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    res.status(200).json({
      success: true,
      user: {
        id: user._id,
        email: user.email,
        userType: user.userType,
        isEmailVerified: user.isEmailVerified,
        isActive: user.isActive,
        profile: user.profile,
        personalDetails: user.personalDetails,
        businessDetails: user.businessDetails,
        staffRole: user.staffRole,
        staffDetails: user.staffDetails,
        createdAt: user.createdAt,
        lastLogin: user.lastLogin
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// Accept only known team-profile fields, trimmed and size-checked
const PHONE = /^[+\d][\d\s-]{6,19}$/;
const URLISH = /^https?:\/\/[^\s]+$/i;
function cleanStaffDetails(b, isAdmin) {
  const str = (v, max) => String(v ?? '').trim().slice(0, max);
  const out = {};
  if (b.fullName !== undefined) {
    out.fullName = str(b.fullName, 80);
    if (out.fullName.length < 2) return { error: 'Please enter your full name.' };
  }
  for (const k of ['phone', 'whatsapp']) {
    if (b[k] === undefined) continue;
    out[k] = str(b[k], 20);
    if (out[k] && !PHONE.test(out[k])) return { error: `Please enter a valid ${k === 'phone' ? 'phone' : 'WhatsApp'} number.` };
  }
  if (isAdmin && b.jobTitle !== undefined) out.jobTitle = str(b.jobTitle, 60);
  if (b.bio !== undefined) out.bio = str(b.bio, 500);
  if (b.address !== undefined) out.address = str(b.address, 200);
  if (b.city !== undefined) out.city = str(b.city, 60);
  if (b.skills !== undefined) {
    const list = Array.isArray(b.skills) ? b.skills : String(b.skills).split(',');
    out.skills = [...new Set(list.map((s) => str(s, 40)).filter(Boolean))].slice(0, 15);
  }
  for (const k of ['dateOfBirth', 'joinedOn']) {
    if (b[k] === undefined) continue;
    if (!b[k]) { out[k] = undefined; continue; }
    const d = new Date(b[k]);
    if (isNaN(d) || d > new Date() || d < new Date('1930-01-01')) return { error: 'Please enter a valid date.' };
    out[k] = d;
  }
  if (b.emergencyContact !== undefined) {
    const e = b.emergencyContact || {};
    out.emergencyContact = { name: str(e.name, 80), phone: str(e.phone, 30), relation: str(e.relation, 40) };
    if (out.emergencyContact.phone && !PHONE.test(out.emergencyContact.phone)) return { error: 'Please enter a valid emergency contact number.' };
  }
  if (b.links !== undefined) {
    const l = b.links || {};
    out.links = {};
    for (const k of ['linkedin', 'github', 'portfolio']) {
      let v = str(l[k], 200);
      if (v && !/^https?:\/\//i.test(v)) v = `https://${v}`;
      if (v && !URLISH.test(v)) return { error: 'Please enter valid links (e.g. https://linkedin.com/in/you).' };
      out.links[k] = v;
    }
  }
  return { data: out };
}

// @desc    Update user profile
// @route   PUT /api/users/profile
// @access  Private
exports.updateProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (req.body.personalDetails && user.userType === 'personal') {
      Object.assign(user.personalDetails, req.body.personalDetails);
    }

    if (req.body.businessDetails && user.userType === 'business') {
      Object.assign(user.businessDetails, req.body.businessDetails);
    }

    // Admins and staff edit their own team profile (job title: admins only — staff titles are set in Staff & Roles)
    if (req.body.staffDetails && ['admin', 'staff'].includes(user.userType)) {
      const r = cleanStaffDetails(req.body.staffDetails, user.userType === 'admin');
      if (r.error) return res.status(400).json({ success: false, message: r.error });
      const cur = user.staffDetails?.toObject ? user.staffDetails.toObject() : (user.staffDetails || {});
      user.staffDetails = { ...cur, ...r.data };
    }

    if (req.body.profile) {
      const { avatar, ...rest } = req.body.profile; // the photo is only set through the upload endpoint
      Object.assign(user.profile, rest);
    }

    await user.save();

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      user: {
        id: user._id,
        email: user.email,
        userType: user.userType,
        profile: user.profile,
        personalDetails: user.personalDetails,
        businessDetails: user.businessDetails,
        staffRole: user.staffRole,
        staffDetails: user.staffDetails,
        isActive: user.isActive,
        isEmailVerified: user.isEmailVerified,
        createdAt: user.createdAt
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Update password
// @route   PUT /api/users/password
// @access  Private
exports.updatePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please provide current password and new password'
      });
    }

    const user = await User.findById(req.user.id).select('+password');

    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect'
      });
    }

    user.password = newPassword;
    await user.save();

    const token = generateToken(user._id);

    res.status(200).json({
      success: true,
      message: 'Password updated successfully',
      token
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Forgot password
// @route   POST /api/users/forgot-password
// @access  Public
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email address'
      });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No user found with this email'
      });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = crypto
      .createHash('sha256')
      .update(resetToken)
      .digest('hex');
    user.resetPasswordExpire = Date.now() + 10 * 60 * 1000;

    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password reset token generated',
      resetToken: resetToken // Send token for development
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Reset password
// @route   PUT /api/users/reset-password/:resetToken
// @access  Public
exports.resetPassword = async (req, res) => {
  try {
    const { password } = req.body;

    if (!password || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a password with at least 6 characters'
      });
    }

    const resetPasswordToken = crypto
      .createHash('sha256')
      .update(req.params.resetToken)
      .digest('hex');

    const user = await User.findOne({
      resetPasswordToken,
      resetPasswordExpire: { $gt: Date.now() }
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired token'
      });
    }

    user.password = password;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    await user.save();

    const token = generateToken(user._id);

    res.status(200).json({
      success: true,
      message: 'Password reset successful',
      token
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Verify email
// @route   GET /api/users/verify-email/:token
// @access  Public
exports.verifyEmail = async (req, res) => {
  try {
    const user = await User.findOne({
      emailVerificationToken: req.params.token
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification token'
      });
    }

    user.isEmailVerified = true;
    user.emailVerificationToken = undefined;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Email verified successfully'
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Get all users (Admin only)
// @route   GET /api/users
// @access  Private/Admin
exports.getAllUsers = async (req, res) => {
  try {
    // Staff only see customer accounts; admins see everyone
    const filter = req.user.userType === 'admin' ? {} : { userType: { $in: ['personal', 'business'] } };
    const users = await User.find(filter).select('-password');
    res.status(200).json({
      success: true,
      count: users.length,
      users
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Get single user (Admin only)
// @route   GET /api/users/:id
// @access  Private/Admin
exports.getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (user && req.user.userType !== 'admin' && !['personal', 'business'].includes(user.userType)) {
      return res.status(403).json({ success: false, message: 'Only an admin can view team accounts.' });
    }
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    res.status(200).json({
      success: true,
      user
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Update user (Admin only)
// @route   PUT /api/users/:id
// @access  Private/Admin
// @desc    Admin sets a new password for a customer or staff account
// @route   PUT /api/users/:id/password
// @access  Admin
exports.adminSetPassword = async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('+password');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.userType === 'admin' && String(user._id) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Another admin must change their own password.' });
    }
    const { password } = req.body;
    if (!password || String(password).length < 8) {
      return res.status(400).json({ success: false, message: 'The new password must be at least 8 characters.' });
    }
    user.password = String(password);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    await user.save();
    audit(req, { entity: { type: 'user', id: String(user._id) }, action: 'user.password_set', meta: { email: user.email } });
    res.json({ success: true, message: 'Password updated' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: 'Could not update the password' });
  }
};

exports.updateUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const isAdmin = req.user.userType === 'admin';
    if (!isAdmin && !['personal', 'business'].includes(user.userType)) {
      return res.status(403).json({ success: false, message: 'Only an admin can change team accounts.' });
    }
    if (user.userType === 'staff') {
      return res.status(400).json({ success: false, message: 'Manage staff accounts from Staff & Roles.' });
    }
    const { isActive, userType } = req.body;
    if (isActive !== undefined) {
      if (user._id.toString() === req.user.id && !isActive) {
        return res.status(400).json({ success: false, message: 'You cannot deactivate your own account' });
      }
      user.isActive = isActive;
    }
    if (userType && isAdmin && userType !== user.userType) {
      // Customers can switch between personal and business; admin rights are never granted from this form
      if (!['personal', 'business'].includes(userType) || !['personal', 'business'].includes(user.userType)) {
        return res.status(400).json({ success: false, message: 'Only personal and business accounts can switch type.' });
      }
      user.userType = userType;
    }

    // Profile details (whitelisted)
    const pick = (src, keys) => Object.fromEntries(keys.filter((k) => src?.[k] !== undefined).map((k) => [k, typeof src[k] === 'string' ? src[k].trim() : src[k]]));
    const ADDR = ['street', 'city', 'country', 'zipCode'];
    const { personalDetails: pd, businessDetails: bd, profile } = req.body;
    if (pd && typeof pd === 'object') {
      const cur = user.personalDetails?.toObject?.() || user.personalDetails || {};
      user.personalDetails = { ...cur, ...pick(pd, ['firstName', 'lastName', 'phoneNumber']),
        address: { ...(cur.address || {}), ...pick(pd.address, ADDR) } };
    }
    if (bd && typeof bd === 'object') {
      const cur = user.businessDetails?.toObject?.() || user.businessDetails || {};
      user.businessDetails = { ...cur, ...pick(bd, ['companyName', 'contactPerson', 'businessPhone', 'industry', 'website']),
        businessAddress: { ...(cur.businessAddress || {}), ...pick(bd.businessAddress, ADDR) } };
    }
    if (profile?.preferences && typeof profile.preferences === 'object') {
      const pr = profile.preferences;
      const cur = user.profile?.preferences?.toObject?.() || user.profile?.preferences || {};
      user.set('profile.preferences', { ...cur, ...pick(pr, ['language', 'timezone']),
        notifications: { ...(cur.notifications || {}), ...pick(pr.notifications, ['email', 'sms']) } });
    }
    if (user.userType === 'personal' && (!user.personalDetails?.firstName || !user.personalDetails?.lastName)) {
      return res.status(400).json({ success: false, message: 'First and last name are required.' });
    }
    if (user.userType === 'business' && (!user.businessDetails?.companyName || !user.businessDetails?.contactPerson)) {
      return res.status(400).json({ success: false, message: 'Company name and contact person are required.' });
    }

    await user.save();
    audit(req, { entity: { type: 'user', id: String(user._id) }, action: 'user.updated', meta: { email: user.email } });

    res.status(200).json({
      success: true,
      message: 'User updated successfully',
      user
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Delete user (Admin only)
// @route   DELETE /api/users/:id
// @access  Private/Admin
exports.deleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    if (user._id.toString() === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'You cannot delete your own admin account'
      });
    }
    if (req.user.userType !== 'admin' && !['personal', 'business'].includes(user.userType)) {
      return res.status(403).json({ success: false, message: 'Only an admin can delete team accounts.' });
    }

    await user.deleteOne();
    await require('./privateMoneyController').eraseFor(user._id); // team members: nobody else can ever open their private notes
    res.status(200).json({
      success: true,
      message: 'User deleted successfully'
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Get user statistics (Admin only)
// @route   GET /api/users/stats/dashboard
// @access  Private/Admin
exports.getUserStats = async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const personalUsers = await User.countDocuments({ userType: 'personal' });
    const businessUsers = await User.countDocuments({ userType: 'business' });
    const adminUsers = await User.countDocuments({ userType: 'admin' });
    const activeUsers = await User.countDocuments({ isActive: true });

    res.status(200).json({
      success: true,
      stats: {
        totalUsers,
        personalUsers,
        businessUsers,
        adminUsers,
        activeUsers
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: 'Server Error',
      error: error.message
    });
  }
};

// @desc    Create a customer account (Admin only). No email is sent; the admin shares the password.
// @route   POST /api/users
// @access  Private/Admin
exports.adminCreateUser = async (req, res) => {
  try {
    const { email, password, userType, personalDetails = {}, businessDetails = {}, isActive = true } = req.body;
    const fail = (message) => res.status(400).json({ success: false, message });

    // Staff are registered in Staff & Roles; admins are never created from here
    if (!['personal', 'business'].includes(userType)) return fail('Choose a personal or business account.');
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) return fail('Enter a valid email address.');
    if (!password || String(password).length < 8) return fail('Set a password of at least 8 characters.');
    if (await User.exists({ email: String(email).toLowerCase().trim() })) return fail('An account with this email already exists.');

    const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== '').map((k) => [k, o[k]]));
    let details = {};
    if (userType === 'personal') {
      if (!personalDetails.firstName || !personalDetails.lastName) return fail('First and last name are required.');
      details = { personalDetails: { ...pick(personalDetails, ['firstName', 'lastName', 'phoneNumber']), address: pick(personalDetails.address || {}, ['city', 'country']) } };
    } else {
      if (!businessDetails.companyName || !businessDetails.contactPerson) return fail('Company name and contact person are required.');
      details = { businessDetails: { ...pick(businessDetails, ['companyName', 'contactPerson', 'businessPhone', 'industry', 'website']), businessAddress: pick(businessDetails.businessAddress || {}, ['city', 'country']) } };
    }

    const user = await User.create({ email, password, userType, isActive: !!isActive, isEmailVerified: true, ...details });
    await audit(req, { entity: { type: 'user', id: String(user._id) }, action: 'user.created', toState: userType, meta: { email: user.email } });

    const out = user.toObject();
    delete out.password;
    res.status(201).json({ success: true, user: out });
  } catch (error) {
    res.status(400).json({ success: false, message: error.errors ? Object.values(error.errors)[0].message : 'Could not create the user.' });
  }
};


// ── Profile photo / company logo ─────────────────────────
const avatarMulter = require('multer');
const avatarPath = require('path');
const avatarFs = require('fs');
const AVATAR_DIR = avatarPath.join(__dirname, '..', 'uploads', 'avatars');
avatarFs.mkdirSync(AVATAR_DIR, { recursive: true });
const avatarUpload = avatarMulter({
  storage: avatarMulter.diskStorage({
    destination: (req, file, cb) => cb(null, AVATAR_DIR),
    filename: (req, file, cb) => cb(null, `${req.user._id}-${Date.now()}${avatarPath.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ['.png', '.jpg', '.jpeg', '.webp'].includes(avatarPath.extname(file.originalname).toLowerCase()) && /^image\//.test(file.mimetype);
    cb(ok ? null : new Error('Use a PNG, JPG or WebP image.'), ok);
  },
}).single('avatar');
const removeOldAvatar = (url) => {
  if (!url || !url.startsWith('/uploads/avatars/')) return;
  try { avatarFs.unlinkSync(avatarPath.join(AVATAR_DIR, avatarPath.basename(url))); } catch {}
};
const meOut = (user) => ({
  id: user._id, _id: user._id, email: user.email, userType: user.userType, profile: user.profile,
  personalDetails: user.personalDetails, businessDetails: user.businessDetails, staffRole: user.staffRole, staffDetails: user.staffDetails,
  isActive: user.isActive, isEmailVerified: user.isEmailVerified, createdAt: user.createdAt,
});

// @route PUT /api/users/me/avatar  (multipart: avatar)
exports.uploadAvatar = (req, res) => avatarUpload(req, res, async (err) => {
  if (err) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'The image must be 2 MB or smaller.' : err.message;
    return res.status(400).json({ success: false, message });
  }
  if (!req.file) return res.status(400).json({ success: false, message: 'Choose an image to upload.' });
  try {
    const user = await User.findById(req.user._id);
    removeOldAvatar(user.profile?.avatar);
    user.set('profile.avatar', `/uploads/avatars/${req.file.filename}`);
    await user.save();
    res.json({ success: true, user: meOut(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: 'Could not save the image.' });
  }
});

// @route DELETE /api/users/me/avatar
exports.removeAvatar = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    removeOldAvatar(user.profile?.avatar);
    user.set('profile.avatar', undefined);
    await user.save();
    res.json({ success: true, user: meOut(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: 'Could not remove the image.' });
  }
};
