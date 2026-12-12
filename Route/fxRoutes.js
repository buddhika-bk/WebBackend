const express = require('express');
const router = express.Router();
const { usdToLkr } = require('../utils/fx');

// GET /api/fx → { rate: LKR per 1 USD, at, source }
router.get('/', async (req, res) => {
  const fx = await usdToLkr();
  res.set('Cache-Control', 'public, max-age=900');
  res.json({ success: true, base: 'USD', quote: 'LKR', ...fx });
});

module.exports = router;
