// src/routes/devices.js

const express = require('express');
const router = express.Router();
const deviceController = require('../controllers/deviceController');
const { body, param, query, validationResult } = require('express-validator');
const scheduleController = require('../controllers/scheduleController');
// Исправляем импорт: деструктурируем нужные элементы
const { loadAllowedModules, allModulesMetadata } = require('../utils/loadModules');
const authorize = require('../middlewares/authorize');
const { interfacesConfig } = require('../config/interfaces');
const deviceStatusController = require('../controllers/deviceStatusController');
const portScanner = require('../utils/portScanner');
const photoController = require('../controllers/photoController');
const usbWebcam = require('../modules/camera/usbWebcam');
const logger = require('../utils/logger');
const { Device } = require('../models');
const os = require('os'); // Импортируем os для определения платформы в /webcams

// Валидатор для UUID
const validateUUID = (paramName) => {
  return param(paramName)
    .isUUID()
    .withMessage(`${paramName} должен быть валидным UUID.`);
};

// Middleware для обработки ошибок валидации (если еще нет)
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
      logger.warn(`[Validation Error] Path: ${req.path}`, errors.array());
      return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Маршрут для получения всех устройств
router.get('/', deviceController.getAllDevices);

// Маршрут для создания нового устройства с валидацией
router.post('/',
  authorize(['admin', 'management']),
  [
    body('type').isIn(['sensor', 'camera', 'lamp', 'irrigation', 'manipulator', 'ventilation', 'other'])
      .withMessage('Недопустимый тип устройства.'),
    body('name').isString().notEmpty().withMessage('Имя устройства не может быть пустым.'), // Обновлено сообщение
    body('location').isString().optional({ nullable: true, checkFalsy: true }), // Разрешаем пустую строку или null
    body('port').optional({ nullable: true }).isInt({ min: 0, max: 65535 })
      .withMessage('Порт должен быть числом от 0 до 65535.'),
    body('interface_type').isString().notEmpty() // Сделаем interface_type обязательным
      .withMessage('Тип интерфейса обязателен и должен быть строкой.'),
    
    // --- НАЧАЛО ИЗМЕНЕНИЙ ВАЛИДАЦИИ INTERFACE_CONFIG ---
    body('interface_config')
      .optional({ nullable: true }) // Делаем сам interface_config опциональным
      .isObject()
      .withMessage('Конфигурация интерфейса должна быть объектом JSON, если передана.')
      .custom((value, { req }) => {
        // Если interface_config не передан или null, пропускаем кастомную валидацию
        if (value === null || value === undefined) {
          // Но если для выбранного interface_type есть обязательные поля, это будет ошибка
          // (эта проверка перенесена в контроллер deviceController.createDevice)
          return true;
        }
        // Для типа 'Other', проверяем, что custom_config является объектом, если он есть
        if (req.body.interface_type === 'Other') {
          if (value.custom_config !== undefined && (typeof value.custom_config !== 'object' || value.custom_config === null)) {
            throw new Error('Для интерфейса "Other", поле "custom_config" внутри "interface_config" должно быть объектом.');
          }
        }
        // Более детальная валидация полей внутри interface_config перенесена в контроллер
        return true;
      }),
    // --- КОНЕЦ ИЗМЕНЕНИЙ ВАЛИДАЦИИ INTERFACE_CONFIG ---

    body('performance').optional({ nullable: true }).isFloat({ min: 0 }) // Разрешим 0 для performance
      .withMessage('Производительность должна быть числом >= 0.'),
    body('performance').custom((value, { req }) => {
      const deviceType = req.body.type;
      const typesRequiringPerformance = ['irrigation', 'lamp', 'ventilation'];
      // Если значение null/undefined, и оно обязательно, то ошибка
      if (typesRequiringPerformance.includes(deviceType) && (value === undefined || value === null || value === '')) {
        throw new Error(`Поле "performance" обязательно и должно быть числом >= 0 для устройства типа "${deviceType}".`);
      }
      return true;
    }),
    body('module').custom((value, { req }) => {
      // ... (валидация модуля остается без изменений) ...
      const deviceType = req.body.type;
      if (!value) {
        throw new Error('Поле module обязательно для всех типов устройств.');
      }
      if (deviceType !== 'other') {
        const typeMetadata = allModulesMetadata[deviceType];
        if (!typeMetadata) {
           throw new Error(`Тип устройства "${deviceType}" не поддерживается или для него нет модулей.`);
        }
        const allowedModuleNames = Object.keys(typeMetadata);
        if (allowedModuleNames.length === 0) {
             throw new Error(`Для типа устройства "${deviceType}" не найдено доступных модулей.`);
        }
        if (!allowedModuleNames.includes(value)) {
          throw new Error(`Недопустимый модуль "${value}" для типа устройства "${deviceType}". Допустимые модули: ${allowedModuleNames.join(', ')}`);
        }
      }
      return true;
    }),
    body('status_poll_interval_minutes').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Интервал опроса статуса должен быть целым числом >= 1.'),
    body('data_poll_interval_minutes').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Интервал опроса данных должен быть целым числом >= 1.'),
  ],
  handleValidationErrors,
  deviceController.createDevice
);

// Маршрут: получение доступных интерфейсов подключения
router.get(
  '/interfaces',
  authorize(['admin', 'management', 'read_only']),
  deviceController.getInterfaces
);

// Маршрут: получение доступных портов и устройств
router.get(
  '/ports',
  authorize(['admin', 'management', 'read_only']),
  async (req, res) => {
    try {
      const availablePorts = await portScanner.getAllPorts();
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

// Маршрут для получения списка доступных модулей (старый, только имена)
router.get(
  '/modules',
  authorize(['admin', 'management', 'read_only']),
  deviceController.getModules
);

// Маршрут: Получение определений всех модулей и их команд
router.get('/modules/definitions',
  authorize(['admin', 'management', 'read_only']),
  deviceController.getAllModuleDefinitions
);

// Обновленный маршрут для получения доступных веб-камер
router.get('/webcams',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  async (req, res) => {
    try {
      // Получаем список доступных веб-камер
      const cameras = await usbWebcam.listCameras(); // Эта функция теперь тоже экспортируется из модуля

      // Получаем список уже добавленных камер для сравнения
      const existingCameras = await Device.findAll({
        where: {
          type: 'camera',
          module: 'usbWebcam' // Ищем только usbWebcam
        },
        attributes: ['id', 'name', 'location', 'is_active', 'interface_config']
      });

      // Формируем информацию о каждой обнаруженной камере
      const camerasInfo = await Promise.all(cameras.map(async (camera) => {
        // Проверяем, есть ли эта камера уже в системе
        const existingDevice = existingCameras.find(
          device => device.interface_config &&
          device.interface_config.deviceIndex === camera.index // Используем camera.index
        );

        // Получаем поддерживаемые разрешения и форматы из самой камеры, если они есть
        let resolutionsInfo = camera.resolutions || { resolutions: [], custom_supported: true, detected: false };
        let formatsInfo = camera.formats || usbWebcam.getSupportedFormats(); // Используем getSupportedFormats из модуля

        // Базовая информация о камере
        const cameraInfo = {
          index: camera.index,
          name: camera.name || `USB Camera ${camera.index}`,
          is_connected: camera.is_connected ?? true, // Если нет информации, считаем подключенной
          is_registered: !!existingDevice,
          device_id: existingDevice?.id || null,
          device_name: existingDevice?.name || null,
          device_location: existingDevice?.location || null,
          is_active: existingDevice?.is_active ?? null, // null если не зарегистрирована
          supported_resolutions: resolutionsInfo.resolutions || [], // Берем список разрешений
          supported_formats: formatsInfo || []
        };

        // Добавляем текущую конфигурацию, если устройство уже зарегистрировано
        if (existingDevice && existingDevice.interface_config) {
          cameraInfo.current_config = {
            resolution: existingDevice.interface_config.resolution || camera.default_config?.resolution || '1280x720',
            quality: existingDevice.interface_config.quality || camera.default_config?.quality || 90,
            format: existingDevice.interface_config.format || camera.default_config?.format || 'JPEG',
            delay: existingDevice.interface_config.delay || camera.default_config?.delay || 5
          };

          // Проверяем, поддерживается ли текущее разрешение
          const currentRes = cameraInfo.current_config.resolution;
          const isSupported = resolutionsInfo.resolutions?.some(r => `${r.width}x${r.height}` === currentRes);

          if (!isSupported && !resolutionsInfo.custom_supported) {
            cameraInfo.resolution_warning = `Внимание: разрешение ${currentRes} может не поддерживаться этой камерой.`;
          }
        } else {
           // Добавляем конфигурацию по умолчанию для незарегистрированных камер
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
        api_version: "1.3", // Увеличиваем версию API
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      logger.error(`Ошибка при получении списка веб-камер: ${error.message}`);
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Маршрут для частичного обновления устройства
router.patch('/:id',
  authorize(['admin', 'management']), // Права доступа
  [ // Валидация
    validateUUID('id'),
    body('name').optional().isString().notEmpty().withMessage('Имя не может быть пустым.'),
    body('location').optional().isString().notEmpty().withMessage('Местоположение не может быть пустым.'),
    body('interface_config').optional().isObject().withMessage('Конфигурация интерфейса должна быть объектом.'),
    body('performance').optional({ nullable: true }).isFloat({ gt: 0 }).withMessage('Производительность должна быть положительным числом.'),
    // Запрещаем изменять тип и модуль через PATCH
    body('type').not().exists().withMessage('Тип устройства изменять нельзя.'),
    body('module').not().exists().withMessage('Модуль устройства изменять нельзя.'),
    body('status_poll_interval_minutes').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Интервал опроса статуса должен быть целым числом >= 1.'),
    body('data_poll_interval_minutes').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Интервал опроса данных должен быть целым числом >= 1.'),
  ],
  handleValidationErrors, // Обработчик ошибок валидации
  deviceController.partiallyUpdateDevice // Новая функция контроллера
);

router.get('/:id', // Убедитесь, что параметр называется :id
  authorize(['admin', 'management', 'read_only']), // Доступ всем аутентифицированным
  [ validateUUID('id') ], // Валидация ID
  handleValidationErrors, // Обработчик ошибок валидации
  deviceController.getDeviceById // Контроллер для получения одного устройства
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
    body('schedule_type').isIn(['interval', 'range', 'custom_times', 'periodic']).withMessage('Недопустимый тип расписания.'),
    body('interval').optional().isInt({ gt: 0 }).withMessage('Интервал должен быть положительным целым числом (для sensor_periodic это секунды, для periodic — минуты).'),
    body('time_ranges').optional().isArray().withMessage('time_ranges должен быть массивом.'),
    body('time_ranges.*.range').optional().matches(/^\d{2}:\d{2}-\d{2}:\d{2}$/).withMessage('range должен быть в формате "HH:MM-HH:MM".'),
    body('time_ranges.*.power').optional().isFloat({ min: 0, max: 100 }).withMessage('power должен быть числом от 0 до 100.'),
    body('custom_times').optional().isArray().withMessage('custom_times должен быть массивом.'),
    body('custom_times.*.time').optional().matches(/^\d{2}:\d{2}$/).withMessage('time должен быть в формате "HH:MM".'),
    body('custom_times.*.volume').optional().isFloat({ gt: 0 }).withMessage('volume должен быть положительным числом.'),
    body('volume').optional().isFloat({ gt: 0 }).withMessage('volume должен быть положительным числом.'),
  ],
  handleValidationErrors,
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


// Маршрут: Получение доступных команд для конкретного устройства
router.get('/:id/available-commands',
  authorize(['admin', 'management', 'read_only']),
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
  deviceController.getDeviceAvailableCommands
);

// Маршрут: Получение списка полей данных устройства
router.get('/:id/data-fields',
  authorize(['admin', 'management', 'read_only']), // Доступно всем
  validateUUID('id'),                             // Валидация ID
  handleValidationErrors,                         // Обработка ошибок валидации
  deviceController.getDeviceDataFields            // Новый контроллер
);

// Маршрут: получение последнего статуса устройства
router.get('/:id/status',
  authorize(['admin', 'management', 'read_only']),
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

// Маршрут: получение истории операций устройства
router.get('/:id/history',
  authorize(['admin', 'management', 'read_only']),
  [
    validateUUID('id'),
    query('limit').optional().isInt({ min: 1 }).toInt(),
    query('offset').optional().isInt({ min: 0 }).toInt(),
    query('operation_type').optional().isString(),
    query('with_status').optional().isBoolean(),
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

// Маршрут: получение фотографий устройства
router.get('/:id/photos',
  authorize(['admin', 'management', 'read_only']),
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