const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

// Import User model - adjust path if needed
const User = require('./models/User');

const createAdminUser = async () => {
  try {
    // Connect to MongoDB
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB successfully');

    // Check if admin already exists
    const existingAdmin = await User.findOne({ userType: 'admin' });
    
    if (existingAdmin) {
      console.log('⚠️  Admin user already exists:');
      console.log(`   Email: ${existingAdmin.email}`);
      console.log(`   User ID: ${existingAdmin._id}`);
      console.log('\n💡 To create another admin, change the email address in the script');
      process.exit(0);
    }

    // Check if any user exists with admin email
    const existingEmail = await User.findOne({ email: 'admin@webpoint.lk' });
    if (existingEmail) {
      console.log('⚠️  User with email admin@webpoint.lk already exists but is not admin');
      console.log('   Current user type:', existingEmail.userType);
      console.log('\n💡 Update the user type to "admin" manually or use a different email');
      process.exit(0);
    }

    // Create admin user
    const adminData = {
      email: 'admin@webpoint.lk',
      password: 'bk@rr#0602',
      userType: 'admin',
      isEmailVerified: true,
      isActive: true,
      profile: {
        avatar: null,
        preferences: {
          language: 'en',
          timezone: 'Asia/Colombo',
          notifications: {
            email: true,
            sms: false
          }
        }
      }
    };

    const admin = await User.create(adminData);

    console.log('\n✅ Admin user created successfully!');
    console.log('═══════════════════════════════════════');
    console.log('📧 Email:    admin@webpoint.lk');
    console.log('🔑 Password: Admin@123456');
    console.log('🆔 User ID:  ' + admin._id);
    console.log('👤 User Type: admin');
    console.log('═══════════════════════════════════════');
    console.log('\n💡 You can now login with these credentials');
    console.log('⚠️  Please change the password after first login for security!\n');
    
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Error creating admin user:');
    console.error('   Error:', error.message);
    
    if (error.code === 11000) {
      console.error('\n⚠️  Duplicate key error. This might mean:');
      console.error('   1. Admin user already exists');
      console.error('   2. Email already in use by another user');
    }
    
    console.error('\n📋 Troubleshooting tips:');
    console.error('   1. Make sure MongoDB is running');
    console.error('   2. Check your .env file has correct MONGODB_URI');
    console.error('   3. Check if MongoDB URI is accessible');
    console.error('   4. Try running: mongod --version to verify MongoDB is installed\n');
    
    process.exit(1);
  }
};

// Run the function

createAdminUser();