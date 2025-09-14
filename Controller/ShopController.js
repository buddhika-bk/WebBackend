const { ObjectId } = require('mongodb');

//Adding the staff controller functions
// In your shopcontroller.js, update the saveShop function:
const saveShop = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('shop');
    
    const { shopname, owner, address, phone1, phone2, opentime, closetime, verifycode } = req.body;

    if (!shopname || !owner || !phone1 || !verifycode) {
      return res.status(400).send({ error: "Required fields not filled" });
    }

    const newShop = {
      shopname, 
      owner, 
      address, 
      phone1, // Use phone1 instead of phonenumber
      phone2, 
      opentime, 
      closetime, 
      verifycode
    };

    const insertResult = await collection.insertOne(newShop);
    res.send(insertResult);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to register Shop" });
  }
};

// Update other functions similarly to use req.app.locals.db

// Function to get all Shop Details
// This function retrieves all Shop details from the database
const getAllShop = async (req, res) => {
  try {
    const db = req.app.locals.db
    const collection = db.collection('shop')
    
    const Shop = await collection.find({}).toArray()
    
    if (Shop.length === 0) {
      return res.status(404).send({ message: "No Shops found" })
    }
    
    res.send(Shop)
  } catch (err) {
    console.error(err)
    res.status(500).send({ error: "Failed to fetch Shops" })
  }
}


// Function to update Shop details
// This function updates the details of a specific Shop Details by ID
const updateShop = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('shop');
    
    // Validate ID format
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid Shop ID format" });
    }
    
    // Validate request body
    if (!req.body || Object.keys(req.body).length === 0) {
      return res.status(400).send({ error: "No update data provided" });
    }
    
    const updateResult = await collection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: req.body }
    );
    
    // Check if document was actually updated
    if (updateResult.matchedCount === 0) {
      return res.status(404).send({ error: "Shop not found" });
    }
    
    if (updateResult.modifiedCount === 0) {
      return res.status(200).send({ message: "No changes made to Shop" });
    }
    
    res.send({
      message: "Shop updated successfully",
      modifiedCount: updateResult.modifiedCount
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to update Shop" });
  }
};

// Function to delete a Shop details
// This function deletes a specific shop details by ID
const deleteShop = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('shop');
    
    // Validate ID format
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid Shop ID format" });
    }
    
    const deleteResult = await collection.deleteOne({
      _id: new ObjectId(req.params.id)
    });
    
    // Check if document was actually deleted
    if (deleteResult.deletedCount === 0) {
      return res.status(404).send({ error: "Shop not found" });
    }
    
    res.send({
      message: "Shop deleted successfully",
      deletedCount: deleteResult.deletedCount
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to delete Shop" });
  }
};


// Function to get a shop details by ID
// This function retrieves a specific shop details by ID
const getShopById = async (req, res) => {
  try {
    const db = req.app.locals.db
    const collection = db.collection('shop')
    
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid ID format" })
    }
    
    const Shop = await collection.findOne({ 
      _id: new ObjectId(req.params.id) 
    })
    
    if (!Shop) {
      return res.status(404).send({ error: "Shop not found" })
    }
    
    res.send(Shop)
  } catch (err) {
    console.error(err)
    res.status(500).send({ error: "Failed to fetch Shop" })
  }
}


// Exporting the functions to be used in the routes
// This allows the functions to be imported in the routes file
module.exports = {
    saveShop,
    getAllShop,
    updateShop,  
    deleteShop,
    getShopById
}