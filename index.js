const express = require('express');
const cors = require('cors');
const { MongoClient } = require('mongodb');
const shopRoute = require('./Route/ShopRoute');
const restaurantRoutes = require('./Route/restaurantRoutes');
const menuRoutes = require('./Route/menuRoutes');
const reviewRoutes = require('./Route/reviewRoutes');

const app = express();
const port = process.env.PORT || 3000;

// MongoDB connection URL
const url = 'mongodb://127.0.0.1:27017';
const client = new MongoClient(url, {
  useNewUrlParser: true,
  useUnifiedTopology: true
});

// Middleware
app.use(cors()); // Enable CORS
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/v1/shop', shopRoute);
app.use('/api/v1/restaurant', restaurantRoutes);
app.use('/api/v1/menu', menuRoutes);
app.use('/api/v1/reviews', reviewRoutes);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

// Connect to MongoDB and start server
async function connectDB() {
  try {
    await client.connect();
    console.log("✅ Connected successfully to MongoDB");

    // Store db instance in app.locals so routes can access it
    app.locals.db = client.db('POS');

    // Start server
    app.listen(port, () => {
      console.log(`🚀 Server running on port ${port}`);
    });
  } catch (err) {
    console.error("❌ Failed to connect to MongoDB", err);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  try {
    await client.close();
    console.log('🔌 MongoDB connection closed');
    process.exit(0);
  } catch (err) {
    console.error('⚠️ Error closing MongoDB connection', err);
    process.exit(1);
  }
});

// Initialize app
connectDB();