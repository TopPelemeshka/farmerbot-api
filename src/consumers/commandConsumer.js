// src/consumers/commandConsumer.js

const { getChannel } = require('../config/rabbitmq');
const Device = require('../models/device');
const Command = require('../models/command');
const commandsConfig = require('../config/commands'); // Импортируем конфигурацию команд
const SensorData = require('../models/sensorData'); // Не забудьте импортировать модель
const OperationHistory = require('../models/operationHistory');

const QUEUE_NAME = 'commands_queue';

const startCommandConsumer = async () => {
  try {
    const channel = getChannel();
    await channel.assertQueue(QUEUE_NAME, { durable: true });
    channel.prefetch(1); // Обработка одного сообщения за раз

    console.log(`Ожидание сообщений в очереди: ${QUEUE_NAME}`);

    channel.consume(QUEUE_NAME, async (msg) => {
      if (msg !== null) {
        const command = JSON.parse(msg.content.toString());
        console.log('Получена команда:', command);

        try {
          // Получение устройства
          const device = await Device.findByPk(command.device_id);
          if (!device) {
            throw new Error(`Устройство с ID ${command.device_id} не найдено.`);
          }

          // Проверка активности устройства
          if (!device.is_active) {
            console.log(`Устройство ${device.id} неактивно. Команда пропущена.`);
            // Обновление статуса команды как неудачной или просто пропуск
            await Command.update(
              { status: 'failed' },
              { where: { command_id: command.command_id } }
            );
            channel.ack(msg);
            return;
          }

          // Получение типа устройства и модуля
          const { type, module } = device;

          // Проверка допустимости команды (дополнительно, если нужно)
          const allowedCommands = commandsConfig[type].commands;
          if (!allowedCommands.includes(command.command_type)) {
            throw new Error(`Команда "${command.command_type}" недопустима для устройства типа "${type}".`);
          }

          // Выполнение команды в зависимости от типа устройства и модуля
          switch (type) {
            case 'sensor':
              await handleSensorCommand(device, command);
              break;
            case 'camera':
              await handleCameraCommand(device, command);
              break;
            case 'lamp':
              await handleLampCommand(device, command);
              break;
            case 'irrigation':
              await handleIrrigationCommand(device, command);
              break;
            case 'ventilation':
              await handleVentilationCommand(device, command);
              break;
            case 'manipulator':
              // Пока не трогаем
              console.log('Manipulator команды пока не обрабатываются.');
              break;
            default:
              throw new Error(`Неизвестный тип устройства: ${type}`);
          }

          // Обновление статуса команды в базе данных
          await Command.update(
            { status: 'executed', executed_at: new Date() },
            { where: { command_id: command.command_id } }
          );

          channel.ack(msg);
          console.log('Команда выполнена и подтверждена.');
        } catch (error) {
          console.error('Ошибка при выполнении команды:', error);
          // Обновление статуса команды как неудачной
          await Command.update(
            { status: 'failed' },
            { where: { command_id: command.command_id } }
          );
          channel.nack(msg, false, false); // Отклоняем сообщение без повторной отправки
        }
      }
    });
  } catch (error) {
    console.error('Ошибка потребителя команд:', error);
  }
};

// Обработчики команд для разных типов устройств

const handleSensorCommand = async (device, command) => {
  const moduleName = device.module;
  const sensorModule = require(`../modules/sensors/${moduleName}`);

  if (!sensorModule || typeof sensorModule.getData !== 'function') {
    throw new Error(`Модуль сенсора "${moduleName}" не поддерживается или отсутствует функция getData.`);
  }

  try {
    const data = await sensorModule.getData(device);
    console.log(`Данные с сенсора (ID: ${device.id}):`, data);

    // Подготовка данных для сохранения
    const sensorData = {
      device_id: device.id,
      timestamp: new Date(),
    };

    // Сопоставление возвращенных данных с полями модели
    if (data.temperature !== undefined) {
      sensorData.temperature = data.temperature;
    }
    if (data.humidity !== undefined) {
      sensorData.humidity = data.humidity;
    }
    if (data.co2 !== undefined) {
      sensorData.co2 = data.co2;
    }
    if (data.light_intensity !== undefined) {
      sensorData.light_intensity = data.light_intensity;
    }
    if (data.soil_moisture !== undefined) {
      sensorData.soil_moisture = data.soil_moisture;
    }
    if (data.soil_ph !== undefined) {
      sensorData.soil_ph = data.soil_ph;
    }
    if (data.pressure !== undefined) {
      sensorData.pressure = data.pressure;
    }
    if (data.oxygen !== undefined) {
      sensorData.oxygen = data.oxygen;
    }
    if (data.uv_index !== undefined) {
      sensorData.uv_index = data.uv_index;
    }
    // Добавьте другие параметры, если сенсор их измеряет

    // Сохранение данных в базе
    await SensorData.create(sensorData);

    // Сохранение успешной операции в истории (если требуется)
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'sensor',
      parameters: command.parameters,
      success: true,
    });

    console.log(`Данные с сенсора ${device.id} успешно сохранены.`);
  } catch (error) {
    console.error('Ошибка при обработке данных сенсора:', error);

    // Сохранение неуспешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'sensor',
      parameters: command.parameters,
      success: false,
    });

    throw error;
  }
};

const handleCameraCommand = async (device, command) => {
  // Пример: получение фото
  const moduleName = device.module;
  const cameraModule = require(`../modules/cameras/${moduleName}`);

  if (!cameraModule || typeof cameraModule.getPhoto !== 'function') {
    throw new Error(`Модуль камеры "${moduleName}" не поддерживается или отсутствует функция getPhoto.`);
  }

  const photo = await cameraModule.getPhoto(device);
  console.log(`Фото с камеры (ID: ${device.id}):`, photo);
  // Здесь можно сохранить фото или выполнить другие действия
};

const handleLampCommand = async (device, command) => {
  const moduleName = device.module;
  const lampModule = require(`../modules/lamps/${moduleName}`);

  if (!lampModule) {
    throw new Error(`Модуль лампы "${moduleName}" не поддерживается.`);
  }

  switch (command.command_type) {
    case 'turnOn':
      const power = command.parameters && command.parameters.power ? command.parameters.power : 100;
      await lampModule.turnOn(device, power);
      break;
    case 'turnOff':
      await lampModule.turnOff(device);
      break;
    default:
      throw new Error(`Неизвестная команда для лампы: ${command.command_type}`);
  }

  // Сохранение успешной операции в истории (если требуется)
  await OperationHistory.create({
    device_id: device.id,
    operation_type: 'lighting',
    parameters: command.parameters,
    success: true,
  });
};

const handleIrrigationCommand = async (device, command) => {
  const moduleName = device.module;
  const irrigationModule = require(`../modules/irrigation/${moduleName}`);

  if (!irrigationModule) {
    throw new Error(`Модуль ирригации "${moduleName}" не поддерживается.`);
  }

  try {
    switch (command.command_type) {
      case 'turnOn':
        await irrigationModule.turnOn(device);
        break;
      case 'turnOff':
        await irrigationModule.turnOff(device);
        break;
      case 'waterVolume':
        await irrigationModule.waterVolume(device, command.parameters.volume);
        break;
      default:
        throw new Error(`Неизвестная команда для полива: ${command.command_type}`);
    }

    // Сохранение успешной операции
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'irrigation',
      parameters: command.parameters,
      success: true,
    });
  } catch (error) {
    // Сохранение неуспешной операции
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'irrigation',
      parameters: command.parameters,
      success: false,
    });
    throw error; // Пробрасываем ошибку дальше
  }
};

const handleVentilationCommand = async (device, command) => {
  const moduleName = device.module;
  const ventilationModule = require(`../modules/ventilation/${moduleName}`);

  if (!ventilationModule) {
    throw new Error(`Модуль вентиляции "${moduleName}" не поддерживается.`);
  }

  switch (command.command_type) {
    case 'turnOn':
      const power = command.parameters && command.parameters.power ? command.parameters.power : 100;
      await ventilationModule.turnOn(device, power);
      break;
    case 'turnOff':
      await ventilationModule.turnOff(device);
      break;
    default:
      throw new Error(`Неизвестная команда для вентиляции: ${command.command_type}`);
  }

  // Сохранение успешной операции в истории (если требуется)
  await OperationHistory.create({
    device_id: device.id,
    operation_type: 'ventilation',
    parameters: command.parameters,
    success: true,
  });
};

module.exports = { startCommandConsumer };
