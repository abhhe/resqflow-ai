const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { extractMessages, getRecentExtractions } = require('../controllers/messageExtractController');

const extractRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many extraction requests. Please try again shortly.' }
});

router.post('/extract', extractRateLimiter, extractMessages);
router.get('/recent', protect, getRecentExtractions);

module.exports = router;
