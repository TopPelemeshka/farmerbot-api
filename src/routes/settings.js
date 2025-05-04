// src/routes/settings.js

const express = require('express');
const router = express.Router();
const settingsController = require('../controllers/settingsController');
const { body, validationResult } = require('express-validator');
const authorize = require('../middlewares/authorize');

// Middleware для обработки ошибок валидации
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// GET /api/settings/retention - Получить настройки хранения
router.get('/settings/retention',
  authorize(['admin']), // Только админ
  settingsController.getRetentionSettings
);

// PUT /api/settings/retention - Обновить настройки хранения
router.put('/settings/retention',
  authorize(['admin']), // Только админ
  [ // Валидация входных данных
    body('sensorDataRetentionDays')
      .optional()
      .isInt({ min: -1 }) // Разрешаем -1 для бессрочного хранения
      .withMessage('sensorDataRetentionDays должен быть целым числом >= -1.'),
    body('historyRetentionDays')
      .optional()
      .isInt({ min: -1 }) // Разрешаем -1 для бессрочного хранения
      .withMessage('historyRetentionDays должен быть целым числом >= -1.'),
  ],
  handleValidationErrors,
  settingsController.updateRetentionSettings
);

module.exports = router;