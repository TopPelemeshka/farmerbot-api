// src/controllers/deviceController.js

const Device = require('../models/device');
const Command = require('../models/command');
const Schedule = require('../models/schedule'); // <-- обязательно подключаем
const { sendCommand } = require('../producers/sendCommand');
const { v4: uuidv4 } = require('uuid');
const commandsConfig = require('../config/commands');
const interfacesConfig = require('../config/interfaces'); // Импортируем конфигурацию интерфейсов
const logger = require('../utils/logger'); // Импортируем логгер
const loadAllowedModules = require('../utils/loadModules');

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
 * Создание нового устройства
 */
const createDevice = async (req, res) => {
  try {
    // Проверка конфигурации интерфейса
    const { interface_type, interface_config } = req.body;
    
    // Установим значения по умолчанию, если они не указаны
    if (!interface_type) {
      req.body.interface_type = 'USB';
    }
    
    if (!interface_config && req.body.interface_type !== 'USB') {
      req.body.interface_config = {};
    }
    
    // Валидация конфигурации интерфейса
    if (interface_type && interfacesConfig.validateInterfaceConfig) {
      const validationErrors = interfacesConfig.validateInterfaceConfig(
        interface_type, 
        interface_config || {}
      );
      
      if (validationErrors.length > 0) {
        return res.status(400).json({ 
          message: 'Ошибка валидации конфигурации интерфейса', 
          errors: validationErrors 
        });
      }
    }
    
    // Создание устройства
    const device = await Device.create(req.body);
    logger.info(`Добавлено новое устройство: ID=${device.id}, Name=${device.name}, Interface=${device.interface_type}`);
    res.status(201).json(device);
  } catch (error) {
    logger.error(`Ошибка при создании устройства: ${error.message}`);
    res.status(400).json({ message: error.message });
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
 * Отправка команды устройству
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

    // Проверка допустимости команды для типа устройства
    const allowedCommands = commandsConfig[device.type]?.commands || [];
    if (!allowedCommands.includes(command_type)) {
      logger.warn(`Недопустимая команда "${command_type}" для устройства типа "${device.type}" (ID=${id})`);
      return res.status(400).json({
        message: `Команда "${command_type}" недопустима для устройства типа "${device.type}".`
      });
    }

    // Создание записи команды в базе данных
    const command = await Command.create({
      command_id: uuidv4(),
      device_id: device.id,
      command_type,
      parameters,
      status: 'queued',
    });

    // Отправка команды в очередь RabbitMQ
    await sendCommand({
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
 * Получение словаря доступных модулей для каждого типа устройства.
 */
const getModules = async (req, res) => {
  try {
    // Используем готовую утилиту загрузки
    const modulesMap = loadAllowedModules(); // { sensor: ['moduleA','moduleB'], camera: [...], ... }
    logger.info('Возвращаем список доступных модулей.');
    res.json(modulesMap);
  } catch (error) {
    logger.error(`Ошибка при получении списка модулей: ${error.message}`);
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

module.exports = {
  getAllDevices,
  createDevice,
  deleteDevice,
  sendDeviceCommand,
  activateDevice,
  deactivateDevice,
  getModules,
  getInterfaces, // Добавляем новый метод
};