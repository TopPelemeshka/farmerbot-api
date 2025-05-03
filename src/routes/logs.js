// src/routes/logs.js

const express = require('express');
const router = express.Router();
const { query, validationResult } = require('express-validator');
const logController = require('../controllers/logController');
const authorize = require('../middlewares/authorize');

// Middleware для обработки ошибок валидации
const handleValidationErrors = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    next();
};

// Получение логов с фильтрацией и пагинацией
router.get('/',
  authorize(['admin']), // Только админы могут просматривать логи
  [
    query('date')
      .optional()
      .isISO8601({ strict: true, strictSeparator: true }) // Формат YYYY-MM-DD
      .withMessage('Параметр date должен быть в формате YYYY-MM-DD.'),
    query('level')
      .optional()
      .toLowerCase() // Приводим к нижнему регистру для сравнения
      .isIn(['error', 'warn', 'info', 'debug', 'verbose', 'silly']) // Допустимые уровни Winston
      .withMessage('Недопустимый уровень лога (level).'),
    query('page')
      .optional()
      .isInt({ min: 1 })
      .toInt() // Преобразуем в число
      .withMessage('page должен быть целым числом больше 0.')
      .default(1), // Значение по умолчанию
    query('limit')
      .optional()
      .isInt({ min: 1, max: 200 }) // Ограничение лимита
      .toInt()
      .withMessage('limit должен быть целым числом от 1 до 200.')
      .default(50), // Значение по умолчанию
  ],
  handleValidationErrors, // Проверяем ошибки валидации
  logController.getLogs   // Вызываем контроллер
);

module.exports = router;