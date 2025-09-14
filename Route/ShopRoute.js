const express = require('express');
const router = express.Router();

const {  saveShop,
    getAllShop,
    updateShop,  
    deleteShop,
    getShopById } = require('../Controller/ShopController');

// router.post('/', saveshop);
router.post('/', saveShop);
router.get('/get', getAllShop);
router.put('/:id', updateShop);
router.delete('/:id', deleteShop);
router.get('/:id', getShopById);

module.exports = router;