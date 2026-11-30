const express = require('express');
const router = express.Router();
const paypalController = require('../controllers/paypalController');
const { optionalAuth } = require('../middleware/authMiddleware');

router.post('/create-order', optionalAuth, paypalController.createOrder);
router.post('/capture-order', optionalAuth, paypalController.captureOrder);

module.exports = router;
