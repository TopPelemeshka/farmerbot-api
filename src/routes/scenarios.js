// src/routes/scenarios.js

const express = require('express');
const router = express.Router();
const scenarioController = require('../controllers/scenarioController');
const { body, param, query, validationResult } = require('express-validator');
const authorize = require('../middlewares/authorize');

// Валидатор для UUID
const validateUUID = (paramName) => {
  return param(paramName)
    .isUUID()
    .withMessage(`${paramName} должен быть валидным UUID.`);
};

// Middleware для проверки ошибок валидации
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Создание нового сценария
router.post('/',
  authorize(['admin', 'management']),
  [ // Добавляем базовую валидацию тела запроса
    body('name').isString().notEmpty().withMessage('Название сценария обязательно.'),
    body('trigger_conditions').isObject().withMessage('Условия триггера должны быть объектом.'),
    body('action_sequence').isArray({ min: 1 }).withMessage('Последовательность действий должна быть непустым массивом.')
  ],
  handleValidationErrors,
  scenarioController.createScenario
);

// Получение списка всех сценариев
router.get('/',
  authorize(['admin', 'management', 'read_only']),
  [ // Валидация параметров пагинации
    query('page').optional().isInt({ min: 1 }).withMessage('page должен быть положительным числом.'),
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit должен быть числом от 1 до 100.')
  ],
  handleValidationErrors,
  scenarioController.getAllScenarios
);

// Получение информации о конкретном сценарии
router.get('/:id',
  authorize(['admin', 'management', 'read_only']),
  validateUUID('id'),
  handleValidationErrors,
  scenarioController.getScenarioById
);

// Полное обновление сценария
router.put('/:id',
  authorize(['admin', 'management']),
  validateUUID('id'),
  [ // Валидация тела запроса (аналогично POST)
    body('name').isString().notEmpty().withMessage('Название сценария обязательно.'),
    body('trigger_conditions').isObject().withMessage('Условия триггера должны быть объектом.'),
    body('action_sequence').isArray({ min: 1 }).withMessage('Последовательность действий должна быть непустым массивом.')
  ],
  handleValidationErrors,
  scenarioController.updateScenario
);

// Частичное обновление сценария
router.patch('/:id',
  authorize(['admin', 'management']),
  validateUUID('id'),
  handleValidationErrors, // Базовая проверка ID
  scenarioController.partiallyUpdateScenario // Контроллер сам разберется с полями
);

// Удаление сценария
router.delete('/:id',
  authorize(['admin', 'management']),
  validateUUID('id'),
  handleValidationErrors,
  scenarioController.deleteScenario
);

// Активация сценария
router.patch('/:id/activate',
  authorize(['admin', 'management']),
  validateUUID('id'),
  handleValidationErrors,
  scenarioController.activateScenario
);

// Деактивация сценария
router.patch('/:id/deactivate',
  authorize(['admin', 'management']),
  validateUUID('id'),
  handleValidationErrors,
  scenarioController.deactivateScenario
);

module.exports = router;