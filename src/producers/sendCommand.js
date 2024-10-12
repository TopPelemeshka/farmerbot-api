// src/producers/sendCommand.js

const { getChannel } = require('../config/rabbitmq');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger'); // Импортируем логгер
const Device = require('../models/device'); // Импортируем модель Device

const QUEUE_NAME = 'commands_queue';

/**
 * Отправка команды в очередь RabbitMQ
 * @param {Object} commandData - Объект данных команды
 * @returns {Object} Отправленная команда с добавленным UUID
 */
const sendCommand = async (commandData) => {
  try {
    // Генерация уникального идентификатора команды, если он не задан
    const command = {
      command_id: commandData.command_id || uuidv4(),
      ...commandData,
      timestamp: commandData.timestamp || new Date().toISOString(),
    };

    const device = await Device.findByPk(command.device_id);
    if (device) {
      command.port = device.port;
      command.performance = device.performance;
    }

    const channel = getChannel();
    await channel.assertQueue(QUEUE_NAME, { durable: true });

    channel.sendToQueue(
      QUEUE_NAME,
      Buffer.from(JSON.stringify(command)),
      { persistent: true }
    );

    logger.info('Команда отправлена в очередь:', command);
    return command;
  } catch (error) {
    logger.error(`Ошибка при отправке команды в очередь: ${error.message}`);
    throw error;
  }
};

module.exports = { sendCommand };
