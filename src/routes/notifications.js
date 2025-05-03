// src/routes/notifications.js

const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notificationController');
const { query, param, validationResult } = require('express-validator');
const authorize = require('../middlewares/authorize');

// Middleware для обработки ошибок валидации
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
      // --- ДОБАВИМ ЛОГ ПРИ ОШИБКЕ ВАЛИДАЦИИ ---
      console.error(`[Validation Error] Path: ${req.path}`, errors.array());
      logger.warn(`[Validation Error] Path: ${req.path}, Errors: ${JSON.stringify(errors.array())}`);
      // ---
      return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Валидатор для UUID
const validateUUID = (paramName) => {
return param(paramName)
  .isUUID()
  .withMessage(`${paramName} должен быть валидным UUID.`);
};

// --- Роуты ---

// GET /api/notifications - Получить список уведомлений (только admin)
router.get('/',
  authorize(['admin']),
  [
    query('page').optional().isInt({ min: 1 }).toInt().withMessage('page должен быть положительным числом.'),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt().withMessage('limit должен быть числом от 1 до 100.'),
    query('is_read').optional().isBoolean().withMessage('is_read должен быть true или false.'),
    query('level').optional().isIn(['info', 'warning', 'error']).withMessage('Неверный уровень level.'),
    query('type').optional().isIn(['storage', 'system', 'security', 'device_error', 'scenario_error', 'info', 'device_maintenance']).withMessage('Неверный тип type.'),
  ],
  handleValidationErrors,
  notificationController.getNotifications
);

// PATCH /api/notifications/:notificationId/read - Пометить уведомление как прочитанное (только admin)
router.patch('/:notificationId/read',
  authorize(['admin']),
  validateUUID('notificationId'),
  handleValidationErrors,
  notificationController.markAsRead
);

// PATCH /api/notifications/read-all - Пометить все как прочитанные (только admin)
router.patch('/read-all',
  authorize(['admin']),
  notificationController.markAllAsRead
);

// DELETE /api/notifications/read - Удалить все прочитанные уведомления (только admin)
router.delete('/read', // <-- Путь совпадает
  authorize(['admin']), // <-- Мидлвар авторизации есть
  // --- УБЕРЕМ handleValidationErrors, Т.К. ВАЛИДАЦИИ НЕТ ---
  // handleValidationErrors, // <-- УБИРАЕМ ЭТОТ МИДЛВАР
  notificationController.deleteReadNotifications // <-- Контроллер правильный
);


// DELETE /api/notifications/:notificationId - Удалить уведомление по ID (только admin)
router.delete('/:notificationId', // <-- Этот роут идет ПОСЛЕ /read
  authorize(['admin']),
  validateUUID('notificationId'), // <-- Здесь есть валидатор
  handleValidationErrors, // <-- Здесь нужен обработчик
  notificationController.deleteNotification
);


module.exports = router;