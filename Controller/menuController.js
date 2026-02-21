const { ObjectId } = require('mongodb');

// Save menu item
const saveMenuItem = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('menu');
    const restaurantCollection = db.collection('restaurant');
    
    const { restaurantId, foodName, image, price, ingredients, discount, specialOffers } = req.body;

    // Validate required fields
    if (!restaurantId || !foodName || !price) {
      return res.status(400).send({ error: "Restaurant ID, Food name, and Price are required" });
    }

    // Check if restaurant exists
    const restaurant = await restaurantCollection.findOne({ restaurantId: restaurantId });
    if (!restaurant) {
      return res.status(404).send({ error: "Restaurant not found" });
    }

    const newMenuItem = {
      restaurantId,
      foodName,
      image: image || null,
      price: parseFloat(price),
      ingredients: ingredients || [],
      discount: discount || 0,
      specialOffers: specialOffers || null,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const insertResult = await collection.insertOne(newMenuItem);
    
    res.status(201).send({
      message: "Menu item added successfully",
      menuItem: newMenuItem,
      insertResult
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to add menu item" });
  }
};

// Get all menu items for a restaurant
const getMenuByRestaurant = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('menu');
    
    const { restaurantId } = req.params;
    
    const menuItems = await collection.find({ restaurantId }).toArray();
    
    if (menuItems.length === 0) {
      return res.status(404).send({ message: "No menu items found for this restaurant" });
    }
    
    res.send(menuItems);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to fetch menu items" });
  }
};

// Get all menu items (all restaurants)
const getAllMenuItems = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('menu');
    
    const menuItems = await collection.find({}).toArray();
    
    if (menuItems.length === 0) {
      return res.status(404).send({ message: "No menu items found" });
    }
    
    res.send(menuItems);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to fetch menu items" });
  }
};

// Get menu item by ID
const getMenuItemById = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('menu');
    
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid menu item ID format" });
    }
    
    const menuItem = await collection.findOne({ 
      _id: new ObjectId(req.params.id) 
    });
    
    if (!menuItem) {
      return res.status(404).send({ error: "Menu item not found" });
    }
    
    res.send(menuItem);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to fetch menu item" });
  }
};

// Update menu item
const updateMenuItem = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('menu');
    
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid menu item ID format" });
    }
    
    if (!req.body || Object.keys(req.body).length === 0) {
      return res.status(400).send({ error: "No update data provided" });
    }
    
    // Add updated timestamp
    req.body.updatedAt = new Date();
    
    // If price is provided, ensure it's a number
    if (req.body.price) {
      req.body.price = parseFloat(req.body.price);
    }
    
    const updateResult = await collection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: req.body }
    );
    
    if (updateResult.matchedCount === 0) {
      return res.status(404).send({ error: "Menu item not found" });
    }
    
    if (updateResult.modifiedCount === 0) {
      return res.status(200).send({ message: "No changes made to menu item" });
    }
    
    res.send({
      message: "Menu item updated successfully",
      modifiedCount: updateResult.modifiedCount
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to update menu item" });
  }
};

// Delete menu item
const deleteMenuItem = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('menu');
    
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid menu item ID format" });
    }
    
    const deleteResult = await collection.deleteOne({
      _id: new ObjectId(req.params.id)
    });
    
    if (deleteResult.deletedCount === 0) {
      return res.status(404).send({ error: "Menu item not found" });
    }
    
    res.send({
      message: "Menu item deleted successfully",
      deletedCount: deleteResult.deletedCount
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to delete menu item" });
  }
};

module.exports = {
  saveMenuItem,
  getMenuByRestaurant,
  getAllMenuItems,
  getMenuItemById,
  updateMenuItem,
  deleteMenuItem
};