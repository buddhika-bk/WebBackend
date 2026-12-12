const QrProfile = require('../models/QrProfile');
const QRCode = require('qrcode');
const path = require('path');
const fs = require('fs');

// Create QR Profile
exports.createQrProfile = async (req, res) => {
  try {
    const { businessName, contactDetails, companyAddress, companyLogo, productDetails, businessBio, category } = req.body;
    
    // Validate required fields
    if (!businessName || !contactDetails || !companyAddress || !companyLogo || !productDetails || !businessBio) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required'
      });
    }

    // Create profile data
    const profileData = {
      businessName,
      contactDetails: {
        phone: contactDetails.phone,
        email: contactDetails.email,
        website: contactDetails.website || '',
        socialMedia: {
          facebook: contactDetails.socialMedia?.facebook || '',
          instagram: contactDetails.socialMedia?.instagram || '',
          twitter: contactDetails.socialMedia?.twitter || '',
          linkedin: contactDetails.socialMedia?.linkedin || ''
        }
      },
      companyAddress: {
        street: companyAddress.street,
        city: companyAddress.city,
        state: companyAddress.state,
        zipCode: companyAddress.zipCode,
        country: companyAddress.country
      },
      companyLogo,
      productDetails,
      businessBio,
      category: category || 'other',
      userId: req.userId || '67a8e2c4f8b3d5a1e2f4b6c8' // Default user ID for testing
    };

    const qrProfile = new QrProfile(profileData);
    await qrProfile.save();

    // Generate QR Code
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const profileUrl = `${frontendUrl}/profile/${qrProfile._id}`;
    
    // Create QR code as data URL
    const qrCodeDataUrl = await QRCode.toDataURL(profileUrl, {
      width: 300,
      margin: 2,
      color: {
        dark: '#1a1a2e',
        light: '#ffffff'
      }
    });

    // Update profile with QR code data
    qrProfile.qrCodeData = qrCodeDataUrl;
    await qrProfile.save();

    res.status(201).json({
      success: true,
      message: 'QR Profile created successfully',
      data: qrProfile
    });
  } catch (error) {
    console.error('Create QR Profile Error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create QR Profile'
    });
  }
};

// Get All QR Profiles (Admin only)
exports.getAllQrProfiles = async (req, res) => {
  try {
    const profiles = await QrProfile.find().sort({ createdAt: -1 });
    res.status(200).json({
      success: true,
      count: profiles.length,
      data: profiles
    });
  } catch (error) {
    console.error('Get All QR Profiles Error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to fetch QR Profiles'
    });
  }
};

// Get Single QR Profile
exports.getQrProfile = async (req, res) => {
  try {
    const { id } = req.params;
    
    // Increment views
    await QrProfile.findByIdAndUpdate(id, { $inc: { views: 1 } });
    
    const profile = await QrProfile.findById(id);
    if (!profile) {
      return res.status(404).json({
        success: false,
        message: 'QR Profile not found'
      });
    }

    res.status(200).json({
      success: true,
      data: profile
    });
  } catch (error) {
    console.error('Get QR Profile Error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to fetch QR Profile'
    });
  }
};

// Update QR Profile
exports.updateQrProfile = async (req, res) => {
  try {
    const { id } = req.params;
    const { businessName, contactDetails, companyAddress, companyLogo, productDetails, businessBio, category } = req.body;

    // Find profile
    const profile = await QrProfile.findById(id);
    if (!profile) {
      return res.status(404).json({
        success: false,
        message: 'QR Profile not found'
      });
    }

    // Update fields
    profile.businessName = businessName || profile.businessName;
    if (contactDetails) {
      profile.contactDetails = {
        phone: contactDetails.phone || profile.contactDetails.phone,
        email: contactDetails.email || profile.contactDetails.email,
        website: contactDetails.website || profile.contactDetails.website,
        socialMedia: {
          facebook: contactDetails.socialMedia?.facebook || profile.contactDetails.socialMedia?.facebook,
          instagram: contactDetails.socialMedia?.instagram || profile.contactDetails.socialMedia?.instagram,
          twitter: contactDetails.socialMedia?.twitter || profile.contactDetails.socialMedia?.twitter,
          linkedin: contactDetails.socialMedia?.linkedin || profile.contactDetails.socialMedia?.linkedin
        }
      };
    }
    if (companyAddress) {
      profile.companyAddress = {
        street: companyAddress.street || profile.companyAddress.street,
        city: companyAddress.city || profile.companyAddress.city,
        state: companyAddress.state || profile.companyAddress.state,
        zipCode: companyAddress.zipCode || profile.companyAddress.zipCode,
        country: companyAddress.country || profile.companyAddress.country
      };
    }
    profile.companyLogo = companyLogo || profile.companyLogo;
    profile.productDetails = productDetails || profile.productDetails;
    profile.businessBio = businessBio || profile.businessBio;
    profile.category = category || profile.category;

    await profile.save();

    res.status(200).json({
      success: true,
      message: 'QR Profile updated successfully',
      data: profile
    });
  } catch (error) {
    console.error('Update QR Profile Error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to update QR Profile'
    });
  }
};

// Delete QR Profile
exports.deleteQrProfile = async (req, res) => {
  try {
    const { id } = req.params;

    const profile = await QrProfile.findByIdAndDelete(id);
    if (!profile) {
      return res.status(404).json({
        success: false,
        message: 'QR Profile not found'
      });
    }

    res.status(200).json({
      success: true,
      message: 'QR Profile deleted successfully'
    });
  } catch (error) {
    console.error('Delete QR Profile Error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to delete QR Profile'
    });
  }
};

// Get QR Profile by User ID
exports.getQrProfilesByUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const profiles = await QrProfile.find({ userId }).sort({ createdAt: -1 });
    
    res.status(200).json({
      success: true,
      count: profiles.length,
      data: profiles
    });
  } catch (error) {
    console.error('Get QR Profiles by User Error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to fetch QR Profiles'
    });
  }
};

// Download QR Code
exports.downloadQrCode = async (req, res) => {
  try {
    const { id } = req.params;
    const profile = await QrProfile.findById(id);
    
    if (!profile) {
      return res.status(404).json({
        success: false,
        message: 'QR Profile not found'
      });
    }

    if (!profile.qrCodeData) {
      return res.status(404).json({
        success: false,
        message: 'QR Code not generated yet'
      });
    }

    // Return QR code data URL for download
    res.status(200).json({
      success: true,
      qrCodeData: profile.qrCodeData
    });
  } catch (error) {
    console.error('Download QR Code Error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to download QR Code'
    });
  }
};