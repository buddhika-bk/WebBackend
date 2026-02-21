const express = require('express');
const router = express.Router();

const {
  saveRestaurant,
  loginRestaurant,
  getAllRestaurants,
  getRestaurantById,
  getRestaurantByRestaurantId,
  updateRestaurant,
  deleteRestaurant,
  simpleAuth
} = require('../Controller/restaurantController');

// Public routes (no authentication required)
router.post('/', saveRestaurant); // Register
router.post('/login', loginRestaurant); // Login
router.get('/get', getAllRestaurants); // Get all restaurants
router.get('/restaurantId/:restaurantId', getRestaurantByRestaurantId); // Get by custom ID
router.get('/:id', getRestaurantById); // Get by MongoDB ID

// Optional: Protected routes (if you want to keep some routes protected with simple auth)
// router.put('/:id', simpleAuth, updateRestaurant);
// router.delete('/:id', simpleAuth, deleteRestaurant);

// If you don't need authentication at all, use these:
router.put('/:id', updateRestaurant);
router.delete('/:id', deleteRestaurant);

module.exports = router;