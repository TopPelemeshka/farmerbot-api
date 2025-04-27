const { getChannel } = require('../config/rabbitmq');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const Device = require('../models/device');
const Command = require('../models/command'); // Добавьте импорт модели Command
const { getInterfaceGlobalConfig } = require('../config/interfaces');

const QUEUE_NAME = 'commands_queue';

const sendCommand = async (commandData) => {
  try {
    // Генерация уникального идентификатора команды, если он не задан
    const command = {
      command_id: commandData.command_id || uuidv4(),
      ...commandData,
      timestamp: commandData.timestamp || new Date().toISOString(),
    };

    // Проверяем, существует ли запись о команде в базе данных
    const existingCommand = await Command.findOne({
      where: { command_id: command.command_id }
    });

    // Если запись не существует, создаем ее
    if (!existingCommand) {
      await Command.create({
        command_id: command.command_id,
        device_id: command.device_id,
        command_type: command.command_type,
        parameters: command.parameters || {},
        status: 'queued',
      });
      logger.info(`Создана запись о команде в БД: ${command.command_id}`);
    }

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