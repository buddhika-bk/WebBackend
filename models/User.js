const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: [true, 'Please provide an email'],
    unique: true,
    lowercase: true,
    trim: true,
    // simple linear-time pattern: the old one backtracked forever on long TLDs (.info, .online…) and froze the server
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Please provide a valid email']
  },
  password: {
    type: String,
    required: [true, 'Please provide a password'],
    minlength: 6,
    select: false
  },
  userType: {
    type: String,
    enum: ['personal', 'business', 'admin', 'staff'],
    required: [true, 'Please specify user type']
  },
  isActive: {
    type: Boolean,
    default: true
  },
  // Company staff (userType 'staff'): role key → StaffRole, plus contact details
  staffRole: { type: String, lowercase: true, trim: true },
  staffDetails: {
    fullName: { type: String, trim: true },
    phone: { type: String, trim: true },
    jobTitle: { type: String, trim: true },
    // Filled in by the team member on their own profile
    whatsapp: { type: String, trim: true },
    bio: { type: String, trim: true, maxlength: 500 },
    skills: [{ type: String, trim: true, maxlength: 40 }],
    dateOfBirth: { type: Date },
    joinedOn: { type: Date },
    address: { type: String, trim: true, maxlength: 200 },
    city: { type: String, trim: true, maxlength: 60 },
    emergencyContact: {
      name: { type: String, trim: true, maxlength: 80 },
      phone: { type: String, trim: true, maxlength: 30 },
      relation: { type: String, trim: true, maxlength: 40 },
    },
    links: {
      linkedin: { type: String, trim: true, maxlength: 200 },
      github: { type: String, trim: true, maxlength: 200 },
      portfolio: { type: String, trim: true, maxlength: 200 },
    },
  },
  lastLogin: {
    type: Date
  },
  personalDetails: {
    firstName: { type: String, trim: true },
    lastName: { type: String, trim: true },
    dateOfBirth: { type: Date },
    phoneNumber: { type: String },
    address: {
      street: { type: String },
      city: { type: String },
      state: { type: String },
      country: { type: String },
      zipCode: { type: String }
    }
  },
  businessDetails: {
    companyName: { type: String, trim: true },
    companyRegistrationNumber: { type: String },
    taxId: { type: String },
    businessPhone: { type: String },
    website: { type: String },
    industry: { type: String },
    numberOfEmployees: { type: Number },
    businessAddress: {
      street: { type: String },
      city: { type: String },
      state: { type: String },
      country: { type: String },
      zipCode: { type: String }
    },
    contactPerson: { type: String, trim: true }
  },
  notificationsReadAt: { type: Date },
  profile: {
    avatar: { type: String },
    preferences: {
      language: { type: String, default: 'en' },
      timezone: { type: String, default: 'UTC' },
      notifications: {
        email: { type: Boolean, default: true },
        sms: { type: Boolean, default: false }
      }
    }
  },
  resetPasswordToken: String,
  resetPasswordExpire: Date,
  emailVerificationToken: String,
  isEmailVerified: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Encrypt password before saving
userSchema.pre('save', async function(next) {
  // return here: without it an unrelated save (e.g. lastLogin) would re-hash the hash
  if (!this.isModified('password')) {
    return next();
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Match user entered password to hashed password in database
userSchema.methods.matchPassword = async function(enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);