const express = require('express');
const { chat } = require('../Controller/assistantController');

const router = express.Router();
router.post('/chat', express.json({ limit: '64kb' }), chat);

module.exports = router;
