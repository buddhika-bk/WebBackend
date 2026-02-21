const express = require('express');
const router = express.Router();

const {
  addReview,
  getAllReviews,
  getReviewsByRestaurantId,
  getReviewById,
  updateReview,
  deleteReview
} = require('../Controller/reviewController');

// Review routes
router.post('/', addReview); // Add review
router.get('/get', getAllReviews); // Get all reviews
router.get('/restaurant/:restaurantId', getReviewsByRestaurantId); // Get reviews by restaurant ID
router.get('/:id', getReviewById); // Get review by ID
router.put('/:id', updateReview); // Update review
router.delete('/:id', deleteReview); // Delete review

module.exports = router;