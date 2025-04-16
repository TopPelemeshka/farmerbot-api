// src/producers/sendCommand.js

const { getChannel } = require('../config/rabbitmq');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const Device = require('../models/device');
const { getInterfaceGlobalConfig } = require('../config/interfaces');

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

    // Получение информации об устройстве
    const device = await Device.findByPk(command.device_id);
    if (device) {
      // Добавляем информацию о параметрах устройства
      command.port = device.port;
      command.performance = device.performance;
      
      // Добавляем информацию об интерфейсе
      command.interface_type = device.interface_type;
      command.interface_config = device.interface_config || {};
      
      // Получаем глобальную конфигурацию для этого типа интерфейса
      const globalConfig = getInterfaceGlobalConfig(device.interface_type);
      command.interface_global_config = globalConfig;
    }

    const channel = getChannel();
    await channel.assertQueue(QUEUE_NAME, { durable: true });

    channel.sendToQueue(
      QUEUE_NAME,
      Buffer.from(JSON.stringify(command)),
      { persistent: true }
    );

    logger.info(`Команда отправлена в очередь: ${JSON.stringify(command)}`);
    return command;
  } catch (error) {
    logger.error(`Ошибка при отправке команды в очередь: ${error.message}`);
    throw error;
  }
};

module.exports = { sendCommand };