const mongoose = require('mongoose');

const qrProfileSchema = new mongoose.Schema({
  businessName: {
    type: String,
    required: [true, 'Business name is required'],
    trim: true,
    maxlength: [100, 'Business name cannot exceed 100 characters']
  },
  contactDetails: {
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true,
      match: [/^\w+([.-]?\w+)*@\w+([.-]?\w+)*(\.\w{2,3})+$/, 'Please provide a valid email']
    },
    website: {
      type: String,
      trim: true
    },
    socialMedia: {
      facebook: { type: String, trim: true },
      instagram: { type: String, trim: true },
      twitter: { type: String, trim: true },
      linkedin: { type: String, trim: true }
    }
  },
  companyAddress: {
    street: { type: String, required: [true, 'Street address is required'], trim: true },
    city: { type: String, required: [true, 'City is required'], trim: true },
    state: { type: String, required: [true, 'State is required'], trim: true },
    zipCode: { type: String, required: [true, 'Zip code is required'], trim: true },
    country: { type: String, required: [true, 'Country is required'], trim: true }
  },
  companyLogo: {
    type: String,
    required: [true, 'Company logo is required']
  },
  productDetails: {
    type: String,
    required: [true, 'Product details are required'],
    trim: true
  },
  businessBio: {
    type: String,
    required: [true, 'Business bio is required'],
    trim: true,
    maxlength: [500, 'Business bio cannot exceed 500 characters']
  },
  category: {
    type: String,
    enum: ['retail', 'restaurant', 'service', 'technology', 'healthcare', 'education', 'other'],
    default: 'other'
  },
  isActive: {
    type: Boolean,
    default: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  qrCodeData: {
    type: String
  },
  views: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

// Index for faster queries
qrProfileSchema.index({ businessName: 'text' });
qrProfileSchema.index({ userId: 1 });

module.exports = mongoose.model('QrProfile', qrProfileSchema);