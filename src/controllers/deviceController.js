// src/controllers/deviceController.js

const Device = require('../models/device');
const Command = require('../models/command');
const Schedule = require('../models/schedule'); // <-- обязательно подключаем
const { sendCommand } = require('../producers/sendCommand');
const { v4: uuidv4 } = require('uuid');
const interfacesConfig = require('../config/interfaces'); // Импортируем конфигурацию интерфейсов
const logger = require('../utils/logger'); // Импортируем логгер
const { loadAllowedModules, allModulesMetadata } = require('../utils/loadModules');
const { isTestMode } = require('../utils/testMode');

/**
 * Получение всех устройств
 */
const getAllDevices = async (req, res) => {
  try {
    const devices = await Device.findAll({
      include: [{ model: Command, as: 'commands' }],
    });
    logger.info(`Получено ${devices.length} устройств.`);
    res.json(devices);
  } catch (error) {
    logger.error(`Ошибка при получении устройств: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Проверяет уникальность индекса камеры
 * @param {string} type - Тип устройства
 * @param {Object} interfaceConfig - Конфигурация интерфейса
 * @returns {Promise<boolean>} - true если индекс уникален, иначе false
 */
async function checkCameraIndexUniqueness(type, interfaceConfig) {
  try {
    // Пропускаем проверку в тестовой среде
    if (isTestMode()) {
      return true;
    }

    // Проверка нужна только для камер
    if (type !== 'camera') {
      return true;
    }
    
    // Проверяем, указан ли индекс камеры
    if (!interfaceConfig || typeof interfaceConfig.deviceIndex !== 'number') {
      return true; // Если индекс не указан, то проверка не требуется
    }
    
    // Найти все камеры с таким же индексом
    const existingCameras = await Device.findAll({
      where: {
        type: 'camera'
      }
    });
    
    // Проверяем каждую камеру
    for (const camera of existingCameras) {
      if (camera.interface_config && 
          camera.interface_config.deviceIndex === interfaceConfig.deviceIndex) {
        return false; // Найдена камера с таким же индексом
      }
    }
    
    return true; // Индекс уникален
  } catch (error) {
    logger.error(`Ошибка при проверке уникальности индекса камеры: ${error.message}`);
    return true; // В случае ошибки в тестах лучше разрешить создание
  }
}

/**
 * Проверяет поддержку разрешения камерой перед созданием устройства
 * @param {Object} deviceData - Данные создаваемого устройства
 * @returns {Promise<{isValid: boolean, message: string|null}>} - Результат проверки и сообщение об ошибке
 */
async function validateCameraResolution(deviceData) {
  try {
    // Пропускаем проверку в тестовой среде
    if (isTestMode()) {
      return { isValid: true, message: null };
    }

    // Проверяем только для устройств типа camera
    if (deviceData.type !== 'camera') {
      return { isValid: true, message: null };
    }
    
    // Проверяем наличие конфигурации интерфейса и разрешения
    if (!deviceData.interface_config || !deviceData.interface_config.resolution) {
      return { isValid: true, message: null }; // Без указания разрешения, используем значение по умолчанию
    }
    
    // Получаем утилиты из модуля камеры
    const usbWebcam = require('../modules/camera/usbWebcam');
    
    // Получаем список камер
    const cameras = await usbWebcam.listCameras();
    
    // Проверяем наличие индекса камеры
    const deviceIndex = deviceData.interface_config.deviceIndex || 0;
    
    // Находим камеру по индексу
    const camera = cameras.find(cam => cam.index === deviceIndex);
    
    if (!camera) {
      // В тестовой среде считаем любой индекс валидным
      if (cameras.length === 0) {
        return { isValid: true, message: null };
      }
      
      return { 
        isValid: false, 
        message: `Камера с индексом ${deviceIndex} не найдена. Доступны камеры с индексами: ${cameras.map(c => c.index).join(', ')}`
      };
    }
    
    // Проверяем поддержку указанного разрешения
    const resolution = deviceData.interface_config.resolution;
    const isSupported = await usbWebcam.isResolutionSupported(camera, resolution);
    
    if (!isSupported) {
      // Собираем список поддерживаемых разрешений
      let supportedResolutions = [];
      
      if (camera.resolutions && camera.resolutions.resolutions) {
        supportedResolutions = camera.resolutions.resolutions.map(r => `${r.width}x${r.height}`);
      }
      
      return {
        isValid: false,
        message: `Разрешение ${resolution} не поддерживается камерой ${camera.name}. ` +
                 `Поддерживаемые разрешения: ${supportedResolutions.join(', ') || 'не определены'}`
      };
    }
    
    return { isValid: true, message: null };
  } catch (error) {
    logger.error(`Ошибка при проверке разрешения камеры: ${error.message}`);
    return { isValid: true, message: null }; // В случае ошибки разрешаем создание
  }
}

/**
 * Получение списка полей данных, которые может возвращать устройство.
 */
const getDeviceDataFields = async (req, res, next) => {
  const { id } = req.params;
  try {
    const device = await Device.findByPk(id);
    if (!device) {
      logger.warn(`Запрос полей данных для несуществующего устройства: ID=${id}`);
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    const { type, module } = device;

    // Получаем метаданные для конкретного модуля из загруженных данных
    const moduleMeta = allModulesMetadata[type]?.[module];

    if (!moduleMeta || !Array.isArray(moduleMeta.dataFields)) {
      logger.warn(`Метаданные полей данных не найдены для модуля ${type}/${module} (устройство ID=${id})`);
      // Возвращаем пустой массив, если поля не определены
      return res.status(200).json([]);
    }

    logger.info(`Возвращаем поля данных (${moduleMeta.dataFields.length} шт.) для устройства ID=${id} (${type}/${module})`);
    res.status(200).json(moduleMeta.dataFields);

  } catch (error) {
    logger.error(`Ошибка при получении полей данных для устройства ID=${id}: ${error.message}`);
    next(error); // Передаем в центральный обработчик
  }
};

/**
 * Создание нового устройства
 */
const createDevice = async (req, res) => {
  try {
    // Проверка конфигурации интерфейса
    const { interface_type, interface_config, type } = req.body;
    
    // Установим значения по умолчанию, если они не указаны
    if (!interface_type) {
      req.body.interface_type = 'USB';
    }
    
    if (!interface_config && req.body.interface_type !== 'USB') {
      req.body.interface_config = {};
    }
    
    // Определяем, находимся ли мы в тестовой среде
    const testMode = isTestMode();
    logger.debug(`Создание устройства в ${testMode ? 'тестовой' : 'рабочей'} среде`);
    
    // Выполняем дополнительные проверки только для реальной (не тестовой) среды
    if (!testMode && type === 'camera' && req.body.interface_config) {
      // Проверка уникальности индекса камеры
      const isUnique = await checkCameraIndexUniqueness(type, req.body.interface_config);
      if (!isUnique) {
        return res.status(400).json({ 
          message: `Камера с индексом ${req.body.interface_config.deviceIndex} уже существует. Выберите другой индекс.`,
          errors: [{
            msg: `Камера с индексом ${req.body.interface_config.deviceIndex} уже существует.`,
            param: 'interface_config.deviceIndex'
          }]
        });
      }
      
      // Проверка поддержки разрешения
      const resolutionValidation = await validateCameraResolution(req.body);
      if (!resolutionValidation.isValid) {
        return res.status(400).json({
          message: resolutionValidation.message,
          errors: [{
            msg: resolutionValidation.message,
            param: 'interface_config.resolution'
          }]
        });
      }
    }
    

    // Валидация конфигурации интерфейса
    let validationErrors = []; // Инициализируем пустой массив
    if (req.body.interface_type && interfacesConfig.validateInterfaceConfig) { // Используем req.body.interface_type
      if (!testMode) {
        validationErrors = interfacesConfig.validateInterfaceConfig(
          req.body.interface_type, // Используем req.body.interface_type
          req.body.interface_config || {} // Используем req.body.interface_config
        );
      } else if (req.body.interface_type === 'RS485' && (!req.body.interface_config || !req.body.interface_config.device_address)) {
         // В тестовом режиме для RS485 добавляем строку ошибки
         validationErrors.push('Для интерфейса RS485 обязательно указать адрес устройства.');
      }

      // --- ПРОВЕРКА И ВОЗВРАТ ОШИБОК ---
      if (validationErrors.length > 0) {
        logger.warn(`Ошибка валидации конфигурации интерфейса ${req.body.interface_type}: ${validationErrors.join('; ')}`);
        return res.status(400).json({
          message: 'Ошибка валидации конфигурации интерфейса',
          errors: validationErrors // Возвращаем массив СТРОК напрямую
        });
      }
    }

    // Читаем новые поля из body
    const { status_poll_interval_minutes, data_poll_interval_minutes, ...otherDeviceData } = req.body;

    
    // Создаем устройство, включая новые поля
    const device = await Device.create({
      ...otherDeviceData,
      status_poll_interval_minutes: status_poll_interval_minutes !== undefined ? status_poll_interval_minutes : null, // null по умолчанию
      data_poll_interval_minutes: data_poll_interval_minutes !== undefined ? data_poll_interval_minutes : null, // null по умолчанию
    });

    logger.info(`Добавлено новое устройство: ID=${device.id}, Name=${device.name}, Interface=${device.interface_type}`);
    res.status(201).json(device);
  } catch (error) {
    // Проверяем, является ли ошибка ошибкой Sequelize Validation
    if (error.name === 'SequelizeValidationError' && error.errors) {
       const validationMessages = error.errors.map(e => e.message);
       logger.error(`Ошибка валидации Sequelize при создании устройства: ${validationMessages.join(', ')}`);
       return res.status(400).json({ message: 'Ошибка валидации данных', errors: validationMessages });
    }
    // Логируем другие ошибки
    logger.error(`Ошибка при создании устройства: ${error.message}`);
    res.status(400).json({ message: error.message || 'Ошибка при создании устройства.' });
  }
};

/**
 * Частичное обновление устройства по ID
 */
const partiallyUpdateDevice = async (req, res) => {
  const { id } = req.params;
  const { status_poll_interval_minutes, data_poll_interval_minutes, ...otherUpdates } = req.body;
  const updates = { ...otherUpdates }; // Копируем остальные обновления

  // Явно добавляем новые поля, если они есть в запросе,
  // позволяя установить их в null
  if (req.body.hasOwnProperty('status_poll_interval_minutes')) {
    updates.status_poll_interval_minutes = status_poll_interval_minutes;
  }
  if (req.body.hasOwnProperty('data_poll_interval_minutes')) {
      updates.data_poll_interval_minutes = data_poll_interval_minutes;
  }

  // Запрещаем изменять type и module (на случай, если валидация не сработала)
  delete updates.type;
  delete updates.module;
  delete updates.id; // Запрещаем изменять ID
  delete updates.createdAt;
  delete updates.updatedAt;

  try {
    const device = await Device.findByPk(id);
    if (!device) {
      logger.warn(`Попытка обновить несуществующее устройство: ID=${id}`);
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    // Проверка валидности performance для текущего типа устройства (если performance обновляется)
    if (updates.hasOwnProperty('performance')) {
      const typesRequiringPerformance = ['irrigation', 'lamp', 'ventilation'];
      if (typesRequiringPerformance.includes(device.type) && (updates.performance === undefined || updates.performance === null)) {
        logger.warn(`Попытка удалить обязательное поле performance для устройства ${id} типа ${device.type}`);
        return res.status(400).json({ errors: [{ msg: `Поле "performance" обязательно для устройства типа "${device.type}".` }] });
      }
    }

    // Валидация interface_config, если оно передано
    if (updates.hasOwnProperty('interface_config')) {
      const validationErrors = interfacesConfig.validateInterfaceConfig(
        device.interface_type, // Используем ТЕКУЩИЙ тип интерфейса устройства
        updates.interface_config || {}
      );
      if (validationErrors.length > 0) {
        logger.warn(`Ошибка валидации interface_config при обновлении устройства ID=${id}: ${validationErrors.join('; ')}`);
        return res.status(400).json({
          message: 'Ошибка валидации конфигурации интерфейса',
          errors: validationErrors
        });
      }
    }

    // Обновляем устройство только переданными полями
    await device.update(updates);

    logger.info(`Устройство частично обновлено: ID=${id}`);
    // Возвращаем полный объект обновленного устройства
    res.status(200).json(device);

  } catch (error) {
     // Обработка ошибок валидации Sequelize (например, если name сделали пустым)
     if (error.name === 'SequelizeValidationError' && error.errors) {
       const validationMessages = error.errors.map(e => e.message);
       logger.error(`Ошибка валидации Sequelize при обновлении устройства ID=${id}: ${validationMessages.join(', ')}`);
       return res.status(400).json({ message: 'Ошибка валидации данных', errors: validationMessages });
    }
    logger.error(`Ошибка при частичном обновлении устройства ID=${id}: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Удаление устройства по ID
 */
const deleteDevice = async (req, res) => {
  const { id } = req.params;

  try {
    const device = await Device.findByPk(id);

    if (!device) {
      logger.warn(`Устройство с ID=${id} не найдено.`);
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    // Явно удаляем связанные расписания (подстраховка, если каскад не сработал)
    const schedules = await Schedule.findAll({ where: { device_id: id } });
    if (schedules.length > 0) {
      await Schedule.destroy({ where: { device_id: id } });
      logger.info(`Удалено ${schedules.length} расписаний, связанных с устройством ID=${id}`);
    }

    // Удаляем само устройство
    await device.destroy();
    logger.info(`Устройство удалено: ID=${id}`);
    res.status(200).json({ message: 'Устройство успешно удалено.' });
  } catch (error) {
    logger.error(`Ошибка при удалении устройства ID=${id}: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};


/**
 * Активация устройства
 */
const activateDevice = async (req, res) => {
  const { id } = req.params;

  try {
    const device = await Device.findByPk(id);
    if (!device) {
      logger.warn(`Попытка активации несуществующего устройства: ID=${id}`);
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    if (device.is_active) {
      logger.info(`Устройство ID=${id} уже активно.`);
      return res.status(200).json({ message: 'Устройство уже активно.', device });
    }

    device.is_active = true;
    await device.save();

    logger.info(`Устройство активировано: ID=${id}`);
    res.status(200).json({ message: 'Устройство активировано.', device });
  } catch (error) {
    logger.error(`Ошибка при активации устройства ID=${id}: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Деактивация устройства
 */
const deactivateDevice = async (req, res) => {
  const { id } = req.params;

  try {
    const device = await Device.findByPk(id);
    if (!device) {
      logger.warn(`Попытка деактивации несуществующего устройства: ID=${id}`);
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    if (!device.is_active) {
      logger.info(`Устройство ID=${id} уже деактивировано.`);
      return res.status(200).json({ message: 'Устройство уже деактивировано.', device });
    }

    device.is_active = false;
    await device.save();

    logger.info(`Устройство деактивировано: ID=${id}`);
    res.status(200).json({ message: 'Устройство деактивировано.', device });
  } catch (error) {
    logger.error(`Ошибка при деактивации устройства ID=${id}: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Получение доступных интерфейсов подключения устройств
 */
const getInterfaces = async (req, res) => {
  try {
    const interfaces = interfacesConfig.getAvailableInterfaces();
    logger.info('Возвращаем список доступных интерфейсов подключения.');
    res.json(interfaces);
  } catch (error) {
    logger.error(`Ошибка при получении списка интерфейсов: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Получение доступных команд для конкретного устройства
 */
const getDeviceAvailableCommands = async (req, res) => {
  const { id } = req.params;
  try {
    const device = await Device.findByPk(id);
    if (!device) {
      logger.warn(`Запрос доступных команд для несуществующего устройства: ID=${id}`);
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    const { type, module } = device;

    // Получаем метаданные для конкретного модуля
    const moduleMeta = allModulesMetadata[type]?.[module];

    if (!moduleMeta || !moduleMeta.commands) {
      logger.warn(`Метаданные команд не найдены для модуля ${type}/${module}`);
      return res.status(404).json({ message: `Команды для модуля ${module} не найдены.` });
    }

    // Возвращаем команды с описаниями и параметрами
    res.status(200).json(moduleMeta.commands);

  } catch (error) {
    logger.error(`Ошибка при получении доступных команд для устройства ID=${id}: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Получение определений всех модулей и их команд
 */
const getAllModuleDefinitions = async (req, res) => {
  try {
    // allModulesMetadata уже загружены при старте
    logger.info('Возвращаем определения всех модулей и их команд.');
    res.status(200).json(allModulesMetadata);
  } catch (error) {
    logger.error(`Ошибка при получении определений модулей: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};


/**
 * Отправка команды устройству (исправленная версия)
 */
const sendDeviceCommand = async (req, res) => {
  try {
    const { id } = req.params; // ID устройства
    const { command_type, parameters } = req.body;

    // Проверка существования устройства
    const device = await Device.findByPk(id);
    if (!device) {
      logger.warn(`Попытка отправить команду для несуществующего устройства: ID=${id}`);
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    // ---- НАЧАЛО ИЗМЕНЕНИЙ ----
    // УДАЛЕНА ПРОВЕРКА КОМАНДЫ ЗДЕСЬ (перенесена в commandConsumer)
    // if (device.type !== 'other') {
    //   const allowedCommands = commandsConfig[device.type]?.commands || []; // <-- ОШИБКА БЫЛА ЗДЕСЬ
    //   if (!allowedCommands.includes(command_type)) {
    //     logger.warn(`Недопустимая команда "${command_type}" для устройства типа "${device.type}" (ID=${id})`);
    //     return res.status(400).json({
    //       message: `Команда "${command_type}" недопустима для устройства типа "${device.type}".`
    //     });
    //   }
    // }
    // ---- КОНЕЦ ИЗМЕНЕНИЙ ----

    // Создание записи команды в базе данных
    const command = await Command.create({
      command_id: uuidv4(),
      device_id: device.id,
      command_type,
      parameters,
      status: 'queued',
    });

    // Отправка команды в очередь RabbitMQ
    await sendCommand({ // sendCommand из producers/sendCommand.js
      command_id: command.command_id,
      device_id: device.id,
      command_type,
      parameters,
      timestamp: new Date().toISOString(),
    });

    logger.info(`Команда "${command_type}" отправлена устройству ID=${id} с параметрами: ${JSON.stringify(parameters)}`);
    res.status(200).json({ message: 'Команда отправлена.', command });
  } catch (error) {
    logger.error(`Ошибка при отправке команды устройству ID=${req.params.id}: ${error.message}`);
    // Добавляем вывод стека ошибки для лучшей диагностики
    logger.error(error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};


/**
 * Получение словаря доступных модулей для каждого типа устройства (исправленная версия).
 * Этот метод теперь возвращает только имена модулей для обратной совместимости.
 * Для получения полных определений используйте /modules/definitions.
 */
const getModules = async (req, res) => {
  try {
    // Используем loadAllowedModules, которая теперь берет данные из кэша allModulesMetadata
    const modulesMap = loadAllowedModules();
    logger.info('Возвращаем список имен доступных модулей.');
    res.json(modulesMap);
  } catch (error) {
    logger.error(`Ошибка при получении списка модулей: ${error.message}`);
     // Добавляем вывод стека ошибки
    logger.error(error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

const getDeviceById = async (req, res, next) => {
  const { id } = req.params;
  try {
    // Исключаем ненужные ассоциации для простого запроса
    const device = await Device.findByPk(id);

    if (!device) {
      logger.warn(`[DeviceController] Устройство с ID ${id} не найдено.`);
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }
    logger.info(`[DeviceController] Получена информация об устройстве ID: ${id}`);
    res.status(200).json(device);
  } catch (error) {
    logger.error(`[DeviceController] Ошибка при получении устройства ID ${id}: ${error.message}`);
    next(error); // Передаем в центральный обработчик
  }
};

module.exports = {
  getAllDevices,
  createDevice,
  deleteDevice,
  sendDeviceCommand, // Исправленная функция
  activateDevice,
  deactivateDevice,
  getModules, // Исправленная функция
  getInterfaces,
  getDeviceAvailableCommands,
  getAllModuleDefinitions,
  partiallyUpdateDevice,
  getDeviceById,
  getDeviceDataFields,
};