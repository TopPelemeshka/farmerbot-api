// src/routes/devices.js

const express = require('express');
const router = express.Router();
const deviceController = require('../controllers/deviceController');
const { body, validationResult } = require('express-validator');
const commandsConfig = require('../config/commands'); // Импортируем конфигурацию команд
const scheduleController = require('../controllers/scheduleController');

// Допустимые модули для каждого типа устройства
const allowedModules = {
  sensor: ['moduleA', 'moduleB', 'moduleC'], // Пример модулей сенсоров
  camera: ['moduleA', 'moduleB'],
  lamp: ['moduleA', 'moduleB'],
  irrigation: ['moduleA', 'moduleB'],
  ventilation: ['moduleA', 'moduleB'],
  manipulator: [], // Пока не трогаем
};

// Маршрут для получения всех устройств
router.get('/', deviceController.getAllDevices);

// Маршрут для создания нового устройства с валидацией
router.post('/',
  [
    body('type').isIn(['sensor', 'camera', 'lamp', 'irrigation', 'manipulator', 'ventilation']),
    body('name').isString().notEmpty(),
    body('location').isString().notEmpty(),
    body('port').isInt({ min: 1, max: 65535 }).withMessage('Порт должен быть числом от 1 до 65535.'),
    body('performance').optional().isFloat({ gt: 0 }).withMessage('Производительность должна быть положительным числом.'),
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

// Маршрут для отправки команды устройству с валидацией
router.post('/:id/commands',
  [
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
router.patch('/:id/activate', deviceController.activateDevice);
router.patch('/:id/deactivate', deviceController.deactivateDevice);

// Маршруты для управления расписанием
router.post('/:id/schedules', scheduleController.createSchedule);
router.get('/:id/schedules', scheduleController.getDeviceSchedules);
router.delete('/:id/schedules/:scheduleId', scheduleController.deleteSchedule);

module.exports = router;
