const { ObjectId } = require('mongodb');

// Add a new review
const addReview = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('reviews');
    
    const { restaurantId, rating, comment, customerName } = req.body;

    // Validate required fields
    if (!restaurantId || !rating) {
      return res.status(400).send({ error: "Restaurant ID and rating are required" });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).send({ error: "Rating must be between 1 and 5" });
    }

    const newReview = {
      restaurantId,
      rating,
      comment: comment || null,
      customerName: customerName || 'Anonymous',
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const insertResult = await collection.insertOne(newReview);
    
    res.status(201).send({
      message: "Review added successfully",
      review: newReview,
      insertResult
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to add review" });
  }
};

// Get all reviews
const getAllReviews = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('reviews');
    
    const reviews = await collection.find({}).toArray();
    
    if (reviews.length === 0) {
      return res.status(404).send({ message: "No reviews found" });
    }
    
    res.send(reviews);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to fetch reviews" });
  }
};

// Get reviews by restaurant ID (custom restaurantId)
const getReviewsByRestaurantId = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('reviews');
    
    const { restaurantId } = req.params;
    
    if (!restaurantId) {
      return res.status(400).send({ error: "Restaurant ID is required" });
    }

    const reviews = await collection.find({ restaurantId: restaurantId }).toArray();
    
    res.send(reviews);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to fetch reviews" });
  }
};

// Get review by ID
const getReviewById = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('reviews');
    
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid review ID format" });
    }
    
    const review = await collection.findOne({ 
      _id: new ObjectId(req.params.id) 
    });
    
    if (!review) {
      return res.status(404).send({ error: "Review not found" });
    }
    
    res.send(review);
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to fetch review" });
  }
};

// Update review
const updateReview = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('reviews');
    
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid review ID format" });
    }
    
    if (!req.body || Object.keys(req.body).length === 0) {
      return res.status(400).send({ error: "No update data provided" });
    }
    
    req.body.updatedAt = new Date();
    
    const updateResult = await collection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: req.body }
    );
    
    if (updateResult.matchedCount === 0) {
      return res.status(404).send({ error: "Review not found" });
    }
    
    res.send({
      message: "Review updated successfully",
      modifiedCount: updateResult.modifiedCount
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to update review" });
  }
};

// Delete review
const deleteReview = async (req, res) => {
  try {
    const db = req.app.locals.db;
    const collection = db.collection('reviews');
    
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({ error: "Invalid review ID format" });
    }
    
    const deleteResult = await collection.deleteOne({
      _id: new ObjectId(req.params.id)
    });
    
    if (deleteResult.deletedCount === 0) {
      return res.status(404).send({ error: "Review not found" });
    }
    
    res.send({
      message: "Review deleted successfully",
      deletedCount: deleteResult.deletedCount
    });
  } catch (err) {
    console.error(err);
    res.status(500).send({ error: "Failed to delete review" });
  }
};

module.exports = {
  addReview,
  getAllReviews,
  getReviewsByRestaurantId,
  getReviewById,
  updateReview,
  deleteReview
};