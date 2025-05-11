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
  authorize(['admin']),
  settingsController.getRetentionSettings
);

// PUT /api/settings/retention - Обновить настройки хранения
router.put('/settings/retention',
  authorize(['admin']),
  [
    body('sensorDataRetentionDays')
      .optional()
      .isInt({ min: -1 })
      .withMessage('sensorDataRetentionDays должен быть целым числом >= -1.'),
    body('historyRetentionDays')
      .optional()
      .isInt({ min: -1 })
      .withMessage('historyRetentionDays должен быть целым числом >= -1.'),
  ],
  handleValidationErrors,
  settingsController.updateRetentionSettings
);

// --- НОВЫЕ МАРШРУТЫ ДЛЯ НАСТРОЕК ДВИЖКА ---
// GET /api/settings/engine - Получить настройки движка
router.get('/settings/engine',
  authorize(['admin']),
  settingsController.getEngineSettings
);

// PUT /api/settings/engine - Обновить настройки движка
router.put('/settings/engine',
  authorize(['admin']),
  [
    body('maxDataAgeMinutes')
      .optional()
      // --- ИЗМЕНЕНИЕ: Сначала проверяем, что это число (или строка, которую можно привести к числу) ---
      .if(body('maxDataAgeMinutes').exists({ checkNull: false })) // Проверяем только если поле передано (не null)
      .isNumeric().withMessage('maxDataAgeMinutes должно быть числовым значением.')
      .custom(value => parseInt(value, 10) >= 0).withMessage('maxDataAgeMinutes должно быть целым числом >= 0.'),
    body('globalStatusPollIntervalMinutes')
      .optional()
      .if(body('globalStatusPollIntervalMinutes').exists({ checkNull: false }))
      .isNumeric().withMessage('globalStatusPollIntervalMinutes должно быть числовым значением.')
      .custom(value => parseInt(value, 10) >= 0).withMessage('globalStatusPollIntervalMinutes должен быть целым числом >= 0.'),
    body('globalDataPollIntervalMinutes')
      .optional()
      .if(body('globalDataPollIntervalMinutes').exists({ checkNull: false }))
      .isNumeric().withMessage('globalDataPollIntervalMinutes должно быть числовым значением.')
      .custom(value => parseInt(value, 10) >= 0).withMessage('globalDataPollIntervalMinutes должен быть целым числом >= 0.'),
  ],
  handleValidationErrors,
  settingsController.updateEngineSettings
);

module.exports = router;