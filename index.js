const express  = require('express');
const cors     = require('cors');
const mongoose = require('mongoose');
const dotenv   = require('dotenv');
const path     = require('path');

dotenv.config();

const shopRoute        = require('./Route/ShopRoute');
const restaurantRoutes = require('./Route/restaurantRoutes');
const menuRoutes       = require('./Route/menuRoutes');
const reviewRoutes     = require('./Route/reviewRoutes');
const userRoutes       = require('./Route/userRoutes');
const messageRoutes    = require('./Route/messageRoutes');
const packageRoutes    = require('./Route/packageRoutes');
const qrprofileRoutes = require('./Route/qrprofileRoutes');
const orderRoutes      = require('./Route/orderRoutes');
const staffRoutes = require('./Route/staffRoutes');
const teamChatRoutes = require('./Route/teamChatRoutes');
const notificationRoutes = require('./Route/notificationRoutes');
const serviceOrderRoutes = require('./Route/serviceOrderRoutes');
const fxRoutes = require('./Route/fxRoutes');
const assistantRoutes = require('./Route/assistantRoutes');
const diaryRoutes = require('./Route/diaryRoutes');
const accountsRoutes = require('./Route/accountsRoutes');
const privateMoneyRoutes = require('./Route/privateMoneyRoutes');
const trafficRoutes = require('./Route/trafficRoutes');
const tangoRoutes = require('./Route/tangoRoutes');

const app  = express();
const port = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/POS';

// ── CORS ──────────────────────────────────────────────
app.use(cors({
  origin: function (origin, callback) {
    const allowed = [
      'http://localhost:5173',
      'http://localhost:3000',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:3000',
      process.env.FRONTEND_URL
    ].filter(Boolean);
    if (!origin) return callback(null, true);
    if (allowed.includes(origin)) return callback(null, true);
    // any localhost port in development (Vite moves to 5174+ when 5173 is busy)
    if (/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return callback(null, true);
    callback(new Error(`CORS blocked: ${origin}`));
  },
  credentials: true,
  methods: ['GET','POST','PUT','DELETE','OPTIONS','PATCH'],
  allowedHeaders: ['Content-Type','Authorization','X-Requested-With','X-Money-Pass']
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ── Routes ────────────────────────────────────────────
app.use('/api/v1/shop',       shopRoute);
app.use('/api/v1/restaurant', restaurantRoutes);
app.use('/api/v1/menu',       menuRoutes);
app.use('/api/v1/reviews',    reviewRoutes);
app.use('/api/users',         userRoutes);
app.use('/api/chat',          messageRoutes);
app.use('/api/packages',      packageRoutes);
app.use('/api/qrprofiles', qrprofileRoutes);
app.use('/api/orders',     orderRoutes);
app.use('/api/staff',      staffRoutes);
app.use('/api/team-chat',  teamChatRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/service-orders', serviceOrderRoutes);
app.use('/api/fx', fxRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/diary', diaryRoutes);
app.use('/api/accounts', accountsRoutes);
app.use('/api/my-money', privateMoneyRoutes);
app.use('/api/visits', trafficRoutes);
app.use('/api/tango', tangoRoutes);

app.get('/', (req, res) => res.json({ message: 'WebPoint POS API v2', status: 'ok' }));

app.use((req, res) => res.status(404).json({ success: false, message: `${req.originalUrl} not found` }));
app.use((err, req, res, next) => {
  console.error('Server error:', err.message);
  res.status(500).json({ success: false, message: err.message || 'Server error' });
});

// ── Start ─────────────────────────────────────────────
async function start() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ MongoDB connected');
    app.listen(port, () => {
      console.log(`🚀 Server on http://localhost:${port}`);
      console.log(`👥 Users API: http://localhost:${port}/api/users`);
      console.log(`💬 Chat API:  http://localhost:${port}/api/chat`);
      console.log(`📦 Pkgs API:  http://localhost:${port}/api/packages`);
    });
  } catch (err) {
    console.error('❌ Startup failed:', err);
    process.exit(1);
  }
}

start();