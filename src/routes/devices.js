// src/routes/devices.js

const express = require('express');
const router = express.Router();
const deviceController = require('../controllers/deviceController');
const { body, param, query, validationResult } = require('express-validator');
const commandsConfig = require('../config/commands'); // Импортируем конфигурацию команд
const scheduleController = require('../controllers/scheduleController');
const loadAllowedModules = require('../utils/loadModules'); // Импортируем утилиту загрузки модулей
const authorize = require('../middlewares/authorize');
const { interfacesConfig } = require('../config/interfaces'); // Импортируем конфигурацию интерфейсов
const deviceStatusController = require('../controllers/deviceStatusController');
const portScanner = require('../utils/portScanner');
const photoController = require('../controllers/photoController');
const usbWebcam = require('../modules/camera/usbWebcam');
const logger = require('../utils/logger');
const { Device } = require('../models');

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
    body('type').isIn(['sensor', 'camera', 'lamp', 'irrigation', 'manipulator', 'ventilation', 'other'])
      .withMessage('Недопустимый тип устройства.'),
      body('name').isString().notEmpty(),
      body('location').isString().notEmpty(),
      body('port').optional({ nullable: true }).isInt({ min: 0, max: 65535 })
        .withMessage('Порт должен быть числом от 0 до 65535.'),
      body('interface_type').optional().isString()
        .withMessage('Тип интерфейса должен быть строкой'),
      body('interface_config').optional().isObject()
        .withMessage('Конфигурация интерфейса должна быть объектом JSON.'),
      body('performance').optional({ nullable: true }).isFloat({ gt: 0 })
        .withMessage('Производительность должна быть положительным числом.'),
      body('performance').custom((value, { req }) => {
        const deviceType = req.body.type;
        const typesRequiringPerformance = ['irrigation', 'lamp', 'ventilation'];
        if (typesRequiringPerformance.includes(deviceType) && (value === undefined || value === null)) { // Проверяем undefined и null
          throw new Error(`Поле "performance" обязательно для устройства типа "${deviceType}".`);
        }
        return true;
      }),
      body('module').custom((value, { req }) => {
        const deviceType = req.body.type;
        if (!value) {
          throw new Error('Поле module обязательно для всех типов устройств.');
        }
        if (deviceType !== 'other') {
          if (!allowedModules[deviceType]) {
             throw new Error(`Для типа устройства "${deviceType}" не найдено доступных модулей.`);
          }
          if (!allowedModules[deviceType].includes(value)) {
            throw new Error(`Недопустимый модуль "${value}" для типа устройства "${deviceType}". Допустимые модули: ${allowedModules[deviceType].join(', ')}`);
          }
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

// Обновленный маршрут для получения доступных веб-камер
// Обновленный маршрут для получения доступных веб-камер
router.get('/webcams',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  async (req, res) => {
    try {
      // Получаем список доступных веб-камер
      const cameras = await usbWebcam.listCameras();
      
      // Получаем список уже добавленных камер для сравнения
      const existingCameras = await Device.findAll({
        where: {
          type: 'camera',
          module: 'usbWebcam'
        },
        attributes: ['id', 'name', 'location', 'is_active', 'interface_config']
      });
      
      // Формируем информацию о каждой обнаруженной камере
      const camerasInfo = await Promise.all(cameras.map(async (camera, index) => {
        // Проверяем, есть ли эта камера уже в системе
        const existingDevice = existingCameras.find(
          device => device.interface_config &&
          device.interface_config.deviceIndex === camera.index // Используем camera.index вместо index
        );
        
        // Проверяем доступные разрешения
        let resolutionsInfo;
        if (camera.resolutions) {
          resolutionsInfo = camera.resolutions;
        } else {
          // Если информация о разрешениях не была добавлена, пытаемся получить её
          resolutionsInfo = await usbWebcam.getCameraResolutions(camera);
        }
        
        // Базовая информация о камере
        const cameraInfo = {
          index: camera.index,
          name: camera.name || `USB Camera ${camera.index}`,
          is_connected: camera.is_connected,
          is_registered: !!existingDevice,
          device_id: existingDevice?.id,
          device_name: existingDevice?.name,
          device_location: existingDevice?.location,
          is_active: existingDevice?.is_active,
          supported_resolutions: resolutionsInfo.resolutions || []
        };
        
        // Добавляем информацию о поддерживаемых форматах
        if (camera.formats) {
          cameraInfo.supported_formats = camera.formats;
        } else {
          cameraInfo.supported_formats = usbWebcam.getSupportedFormats();
        }
        
        // Добавляем текущую конфигурацию, если устройство уже зарегистрировано
        if (existingDevice && existingDevice.interface_config) {
          cameraInfo.current_config = {
            resolution: existingDevice.interface_config.resolution || '1280x720',
            quality: existingDevice.interface_config.quality || 90,
            format: existingDevice.interface_config.format || 'JPEG',
            delay: existingDevice.interface_config.delay || 5
          };
          
          // Проверяем, поддерживается ли текущее разрешение
          if (existingDevice.interface_config.resolution && cameraInfo.supported_resolutions.length > 0) {
            const [width, height] = existingDevice.interface_config.resolution.split('x').map(Number);
            const isSupported = cameraInfo.supported_resolutions.some(r => 
              r.width === width && r.height === height
            );
            
            if (!isSupported) {
              cameraInfo.resolution_warning = `Внимание: разрешение ${existingDevice.interface_config.resolution} может не поддерживаться этой камерой.`;
            }
          }
        } else {
          cameraInfo.default_config = camera.default_config || {
            resolution: '1280x720',
            format: 'JPEG',
            quality: 90,
            delay: 5
          };
        }
        
        // Добавляем технические данные о камере
        cameraInfo.device_info = camera.device_info || {};
        cameraInfo.platform = camera.platform || os.platform();
        cameraInfo.source = camera.source || 'unknown';
        
        return cameraInfo;
      }));
      
      res.status(200).json({
        total: cameras.length,
        cameras: camerasInfo,
        api_version: "1.2", // Увеличиваем версию API
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      logger.error(`Ошибка при получении списка веб-камер: ${error.message}`);
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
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

// Маршрут для получения доступных портов и устройств
router.get(
  '/ports',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  async (req, res) => {
    try {
      // Получаем все доступные порты
      const availablePorts = await portScanner.getAllPorts();
      
      // Получаем все занятые порты
      const occupiedPorts = await portScanner.getOccupiedPorts();
      
      res.status(200).json({
        available: availablePorts,
        occupied: occupiedPorts
      });
    } catch (error) {
      logger.error(`Ошибка при получении списка портов: ${error.message}`);
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Маршрут для получения фотографий устройства
router.get('/:id/photos',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  [
    validateUUID('id'),
    query('page').optional().isInt({ min: 1 }).withMessage('page должен быть положительным числом.'),
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit должен быть числом от 1 до 100.'),
    query('sort').optional().isIn(['newest', 'oldest', 'size_asc', 'size_desc']).withMessage('sort должен быть одним из: newest, oldest, size_asc, size_desc.')
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  photoController.getDevicePhotos
);





module.exports = router;