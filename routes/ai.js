const express = require('express');
const router = express.Router();
const wrapAsync = require('../utils/wrapasync.js');
const aiController = require('../controllers/ai.js');

// AI Destination Search Routes (Supports both POST and GET for bookmarking/reloads)
router.post('/search', wrapAsync(aiController.search));
router.get('/search', wrapAsync(aiController.search));

module.exports = router;
