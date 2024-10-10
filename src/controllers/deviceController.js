// src/controllers/deviceController.js

const Device = require('../models/device');
const Command = require('../models/command');
const { sendCommand } = require('../producers/sendCommand');
const { v4: uuidv4 } = require('uuid');
const commandsConfig = require('../config/commands'); // Импортируем конфигурацию команд

// Пример контроллера для получения всех устройств
const getAllDevices = async (req, res) => {
  try {
    const devices = await Device.findAll({
      include: [{ model: Command, as: 'commands' }],
    });
    res.json(devices);
  } catch (error) {
    console.error('Ошибка при получении устройств:', error);
    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
};

// Пример контроллера для создания нового устройства
const createDevice = async (req, res) => {
  try {
    const { type, name, location, module } = req.body;
    const newDevice = await Device.create({ type, name, location, module });
    res.status(201).json(newDevice);
  } catch (error) {
    console.error('Ошибка при создании устройства:', error);
    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
};

// Пример контроллера для отправки команды устройству
const sendDeviceCommand = async (req, res) => {
  try {
    const { id } = req.params; // ID устройства
    const { command_type, parameters } = req.body;

    // Проверка существования устройства
    const device = await Device.findByPk(id);
    if (!device) {
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    // Проверка допустимости команды для типа устройства
    const allowedCommands = commandsConfig[device.type].commands;
    if (!allowedCommands.includes(command_type)) {
      return res.status(400).json({ message: `Команда "${command_type}" недопустима для устройства типа "${device.type}".` });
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

    res.status(200).json({ message: 'Команда отправлена.', command });
  } catch (error) {
    console.error('Ошибка при отправке команды:', error);
    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
};

// Активация устройства
const activateDevice = async (req, res) => {
  try {
    const { id } = req.params;
    const device = await Device.findByPk(id);
    if (!device) {
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }
    device.is_active = true;
    await device.save();
    res.status(200).json({ message: 'Устройство активировано.', device });
  } catch (error) {
    console.error('Ошибка при активации устройства:', error);
    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
};

// Деактивация устройства
const deactivateDevice = async (req, res) => {
  try {
    const { id } = req.params;
    const device = await Device.findByPk(id);
    if (!device) {
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }
    device.is_active = false;
    await device.save();
    res.status(200).json({ message: 'Устройство деактивировано.', device });
  } catch (error) {
    console.error('Ошибка при деактивации устройства:', error);
    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
};

module.exports = {
  getAllDevices,
  createDevice,
  sendDeviceCommand,
  activateDevice,
  deactivateDevice,
};
