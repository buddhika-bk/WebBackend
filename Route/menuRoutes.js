const express = require('express');
const router = express.Router();

const {
  saveMenuItem,
  getMenuByRestaurant,
  getAllMenuItems,
  getMenuItemById,
  updateMenuItem,
  deleteMenuItem
} = require('../Controller/menuController');

// Menu routes
router.post('/', saveMenuItem);
router.get('/get', getAllMenuItems);
router.get('/restaurant/:restaurantId', getMenuByRestaurant);
router.get('/:id', getMenuItemById);
router.put('/:id', updateMenuItem);
router.delete('/:id', deleteMenuItem);

module.exports = router;