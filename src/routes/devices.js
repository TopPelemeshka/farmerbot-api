// src/routes/devices.js

const express = require('express');
const router = express.Router();
const deviceController = require('../controllers/deviceController');
const { body, validationResult } = require('express-validator');
const { sequelize } = require('../config/db');


// Маршрут для получения всех устройств
router.get('/', deviceController.getAllDevices);

// Маршрут для создания нового устройства с валидацией
router.post('/',
  [
    body('type').isIn(['sensor', 'camera', 'lamp', 'irrigation', 'manipulator']),
    body('name').isString().notEmpty(),
    body('location').isString().notEmpty(),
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

module.exports = router;
