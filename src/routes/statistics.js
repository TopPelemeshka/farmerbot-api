// src/routes/statistics.js
const express = require('express');
const router = express.Router();
const { query, validationResult } = require('express-validator');
const { getStatistics } = require('../controllers/statisticsController');
const authorize = require('../middlewares/authorize');

// Валидация входных данных
const allowedTypes = ['temperature', 'humidity', 'co2', 'light_intensity', 'soil_moisture', 'soil_ph', 'pressure', 'oxygen', 'uv_index'];
const allowedGroups = ['minute', 'hour', 'day'];

router.get('/',
  [
    query('type').isIn(allowedTypes).withMessage(`type должен быть одним из: ${allowedTypes.join(', ')}`),
    query('group_by').isIn(allowedGroups).withMessage(`group_by должен быть одним из: ${allowedGroups.join(', ')}`),
    query('start_date').isISO8601().withMessage('start_date должен быть в формате ISO8601'),
    query('end_date').isISO8601().withMessage('end_date должен быть в формате ISO8601')
  ],
  (req, res, next) => {
    const errors = validationResult(req);
    if(!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  getStatistics
);

module.exports = router;
