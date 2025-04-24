// src/routes/devices.js

const express = require('express');
const router = express.Router();
const deviceController = require('../controllers/deviceController');
const { body, param, validationResult } = require('express-validator');
const commandsConfig = require('../config/commands'); // Импортируем конфигурацию команд
const scheduleController = require('../controllers/scheduleController');
const loadAllowedModules = require('../utils/loadModules'); // Импортируем утилиту загрузки модулей
const authorize = require('../middlewares/authorize');
const { interfacesConfig } = require('../config/interfaces'); // Импортируем конфигурацию интерфейсов
const deviceStatusController = require('../controllers/deviceStatusController');

// Валидатор для UUID
const validateUUID = (paramName) => {
  return param(paramName)
    .isUUID()
    .withMessage(`${paramName} должен быть валидным UUID.`);
};

// Загрузка допустимых модулей динамически
const allowedModules = loadAllowedModules();

// Маршрут для получения всех устройств
router.get('/', deviceController.getAllDevices);

// Маршрут для создания нового устройства с валидацией
router.post('/',
  authorize(['admin', 'management']), // Только admin и management могут создавать устройства
  [
    body('type').isIn(['sensor', 'camera', 'lamp', 'irrigation', 'manipulator', 'ventilation']),
    body('name').isString().notEmpty(),
    body('location').isString().notEmpty(),
    // Порт теперь не обязателен, но если указан, должен быть в диапазоне
    body('port').optional({ nullable: true }).isInt({ min: 0, max: 65535 })
      .withMessage('Порт должен быть числом от 0 до 65535.'),
    // Новое поле interface_type - опционально (по умолчанию 'USB')
    body('interface_type').optional().isString()
      .withMessage('Тип интерфейса должен быть строкой'),
    // Новое поле interface_config - опциональное, но должно быть объектом
    body('interface_config').optional().isObject()
      .withMessage('Конфигурация интерфейса должна быть объектом JSON.'),
    body('performance').optional({ nullable: true }).isFloat({ gt: 0 })
      .withMessage('Производительность должна быть положительным числом.'),
    body('performance').custom((value, { req }) => {
      const deviceType = req.body.type;
      const typesRequiringPerformance = ['irrigation', 'lamp', 'ventilation'];
      if (typesRequiringPerformance.includes(deviceType) && !value) {
        throw new Error(`Поле "performance" обязательно для устройства типа "${deviceType}".`);
      }
      return true;
    }),
    body('module').custom((value, { req }) => {
      const deviceType = req.body.type;
      if (!value) {
        throw new Error('Поле module обязательно для всех типов устройств.');
      }
      if (allowedModules[deviceType] && !allowedModules[deviceType].includes(value)) {
        throw new Error(`Недопустимый модуль для типа устройства "${deviceType}". Допустимые модули: ${allowedModules[deviceType].join(', ')}`);
      }
      return true;
    }),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  deviceController.createDevice
);

// Маршрут для удаления устройства
router.delete('/:id',
  authorize(['admin', 'management']), // Только admin и management могут удалять устройства
  [
    validateUUID('id'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  deviceController.deleteDevice
);

// Маршрут для отправки команды устройству с валидацией
router.post('/:id/commands',
  authorize(['admin', 'management']), // Только admin и management могут отправлять команды
  [
    validateUUID('id'),
    body('command_type').isString().notEmpty(),
    body('parameters').optional().isObject(),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  deviceController.sendDeviceCommand
);

// Маршруты для активации/деактивации устройства
router.patch('/:id/activate',
  authorize(['admin', 'management']), // Только admin и management могут активировать устройства
  [
    validateUUID('id'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  deviceController.activateDevice
);

router.patch('/:id/deactivate',
  authorize(['admin', 'management']), // Только admin и management могут деактивировать устройства
  [
    validateUUID('id'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  deviceController.deactivateDevice
);

// Маршруты для управления расписанием
router.post('/:id/schedules',
  authorize(['admin', 'management']), // Только admin и management могут управлять расписаниями
  [
    validateUUID('id'),
    body('schedule_type').isIn(['interval', 'range', 'custom_times', 'periodic', 'sensor_periodic']).withMessage('Недопустимый тип расписания.'),
    body('interval').optional().isInt({ gt: 0 }).withMessage('Интервал должен быть положительным целым числом (для sensor_periodic это секунды, для periodic — минуты).'),
    body('time_ranges').optional().isArray().withMessage('time_ranges должен быть массивом.'),
    body('time_ranges.*.range').matches(/^\d{2}:\d{2}-\d{2}:\d{2}$/).withMessage('range должен быть в формате "HH:MM-HH:MM".'),
    body('time_ranges.*.power').isFloat({ min: 0, max: 100 }).withMessage('power должен быть числом от 0 до 100.'),
    body('custom_times').optional().isArray().withMessage('custom_times должен быть массивом.'),
    body('custom_times.*.time').matches(/^\d{2}:\d{2}$/).withMessage('time должен быть в формате "HH:MM".'),
    body('custom_times.*.volume').isFloat({ gt: 0 }).withMessage('volume должен быть положительным числом.'),
    body('volume').optional().isFloat({ gt: 0 }).withMessage('volume должен быть положительным числом.'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  scheduleController.createSchedule
);

router.get('/:id/schedules',
  authorize(['admin', 'management', 'read_only']), // Разрешено читать расписания всем ролям
  [
    validateUUID('id'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  scheduleController.getDeviceSchedules
);

router.delete('/:id/schedules/:scheduleId',
  authorize(['admin', 'management']), // Только admin и management могут удалять расписания
  [
    validateUUID('id'),
    validateUUID('scheduleId'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  scheduleController.deleteSchedule
);

// Маршрут для получения списка доступных модулей
router.get(
  '/modules',
  authorize(['admin', 'management', 'read_only']), // Или оставьте пусто, если нужно, чтобы все могли
  deviceController.getModules
);

// Новый маршрут: получение доступных интерфейсов подключения
router.get(
  '/interfaces',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  deviceController.getInterfaces
);

router.get('/:id/status',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  [
    validateUUID('id'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  deviceStatusController.getDeviceStatus
);

// Маршрут для получения истории операций устройства
router.get('/:id/history',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  [
    validateUUID('id'),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  deviceStatusController.getDeviceOperationHistory
);

module.exports = router;