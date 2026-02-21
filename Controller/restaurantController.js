const { ObjectId } = require('mongodb');

// Generate unique restaurant ID
const generateRestaurantId = () => {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `REST-${timestamp}-${random}`.toUpperCase();
};

// Save/Restaurant Restaurant
const saveRestaurant = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('restaurant');
    
    const { restaurantName, location, contactNumber, ownerName, ownerContactNumber } = req.body;

    // Validate required fields
    if (!restaurantName || !location || !contactNumber || !ownerName || !ownerContactNumber) {
      return res.status(400).send({ error: "All fields are required" });
    }

    // Check if owner name already exists
    const existingOwner = await collection.findOne({ ownerName });
    if (existingOwner) {
      return res.status(400).send({ error: "Owner name already exists" });
    }

    const newRestaurant = {
      restaurantId: generateRestaurantId(),
      restaurantName,
      location,
      contactNumber,
      ownerName,
      ownerContactNumber, // Store plain text (as per your requirement)
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const insertResult = await collection.insertOne(newRestaurant);
    
    res.status(201).send({
      message: "Restaurant registered successfully. Please login with owner name and mobile number.",
      restaurant: newRestaurant,
      insertResult
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to register restaurant" });
  }
};

// Login Restaurant (Simple authentication without JWT)
const loginRestaurant = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('restaurant');
    
    const { ownerName, ownerContactNumber } = req.body;

    // Validate required fields
    if (!ownerName || !ownerContactNumber) {
      return res.status(400).send({ error: "Owner name and mobile number are required" });
    }

    // Find restaurant by owner name
    const restaurant = await collection.findOne({ ownerName });

    if (!restaurant) {
      return res.status(401).send({ error: "Invalid credentials" });
    }

    // Direct comparison (plain text as per your requirement)
    if (restaurant.ownerContactNumber !== ownerContactNumber) {
      return res.status(401).send({ error: "Invalid credentials" });
    }

    // Instead of JWT, we'll return the restaurant data and a simple session token
    // You can use this for simple authentication
    const sessionToken = Buffer.from(`${restaurant._id}-${Date.now()}`).toString('base64');

    res.send({
      message: "Login successful",
      sessionToken, // Simple token (not JWT)
      restaurant: {
        _id: restaurant._id,
        restaurantId: restaurant.restaurantId,
        restaurantName: restaurant.restaurantName,
        location: restaurant.location,
        contactNumber: restaurant.contactNumber,
        ownerName: restaurant.ownerName,
        ownerContactNumber: restaurant.ownerContactNumber,
        createdAt: restaurant.createdAt,
        updatedAt: restaurant.updatedAt
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to login" });
  }
};

// Get all restaurants
const getAllRestaurants = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('restaurant');
    
    const restaurants = await collection.find({}).toArray();
    
    if (restaurants.length === 0) {
      return res.status(404).send({ message: "No restaurants found" });
    }
    
    res.send(restaurants);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to fetch restaurants" });
  }
};

// Get restaurant by ID
const getRestaurantById = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('restaurant');
    
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid restaurant ID format" });
    }
    
    const restaurant = await collection.findOne({ 
      _id: new ObjectId(req.params.id) 
    });
    
    if (!restaurant) {
      return res.status(404).send({ error: "Restaurant not found" });
    }
    
    res.send(restaurant);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to fetch restaurant" });
  }
};

// Get restaurant by restaurantId (custom ID)
const getRestaurantByRestaurantId = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('restaurant');
    
    const { restaurantId } = req.params;
    
    const restaurant = await collection.findOne({ restaurantId: restaurantId });
    
    if (!restaurant) {
      return res.status(404).send({ error: "Restaurant not found" });
    }
    
    res.send(restaurant);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to fetch restaurant" });
  }
};

// Update restaurant
const updateRestaurant = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('restaurant');
    
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid restaurant ID format" });
    }
    
    if (!req.body || Object.keys(req.body).length === 0) {
      return res.status(400).send({ error: "No update data provided" });
    }
    
    // Add updated timestamp
    req.body.updatedAt = new Date();
    
    const updateResult = await collection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: req.body }
    );
    
    if (updateResult.matchedCount === 0) {
      return res.status(404).send({ error: "Restaurant not found" });
    }
    
    if (updateResult.modifiedCount === 0) {
      return res.status(200).send({ message: "No changes made to restaurant" });
    }
    
    res.send({
      message: "Restaurant updated successfully",
      modifiedCount: updateResult.modifiedCount
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to update restaurant" });
  }
};

// Delete restaurant
const deleteRestaurant = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('restaurant');
    
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid restaurant ID format" });
    }
    
    // Also delete all related menu items and reviews
    const menuCollection = db.collection('menu');
    const reviewCollection = db.collection('reviews');
    
    // Get restaurant to find its restaurantId
    const restaurant = await collection.findOne({ _id: new ObjectId(req.params.id) });
    
    if (!restaurant) {
      return res.status(404).send({ error: "Restaurant not found" });
    }
    
    // Delete restaurant
    const deleteResult = await collection.deleteOne({
      _id: new ObjectId(req.params.id)
    });
    
    // Delete related menu items
    await menuCollection.deleteMany({ restaurantId: restaurant.restaurantId });
    
    // Delete related reviews
    await reviewCollection.deleteMany({ restaurantId: restaurant.restaurantId });
    
    res.send({
      message: "Restaurant and all related data deleted successfully",
      deletedCount: deleteResult.deletedCount
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to delete restaurant" });
  }
};

// Simple authentication middleware (optional - can be removed if not needed)
const simpleAuth = (req, res, next) => {
  const sessionToken = req.headers['authorization']?.split(' ')[1];
  
  if (!sessionToken) {
    return res.status(401).send({ error: "Access denied. No session token provided." });
  }
  
  // You can add session validation logic here if needed
  // For now, we'll just pass through
  next();
};

module.exports = {
  saveRestaurant,
  loginRestaurant,
  getAllRestaurants,
  getRestaurantById,
  getRestaurantByRestaurantId,
  updateRestaurant,
  deleteRestaurant,
  simpleAuth
};