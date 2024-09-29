// src/consumers/commandConsumer.js

const { getChannel } = require('../config/rabbitmq');
const Device = require('../models/device');
const Command = require('../models/command');
const commandsConfig = require('../config/commands'); // Импортируем конфигурацию команд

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
  // Пример: получение данных с сенсора
  // Используй соответствующий модуль для устройства
  const moduleName = device.module;
  const sensorModule = require(`../modules/sensors/${moduleName}`);

  if (!sensorModule || typeof sensorModule.getData !== 'function') {
    throw new Error(`Модуль сенсора "${moduleName}" не поддерживается или отсутствует функция getData.`);
  }

  const data = await sensorModule.getData(device);
  console.log(`Данные с сенсора (ID: ${device.id}):`, data);
  // Здесь можно сохранить данные в базу или выполнить другие действия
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
      await lampModule.turnOn(device);
      break;
    case 'setPower':
      if (!command.parameters || typeof command.parameters.power !== 'number') {
        throw new Error('Параметр "power" обязателен и должен быть числом для команды "setPower".');
      }
      await lampModule.setPower(device, command.parameters.power);
      break;
    case 'turnOff':
      await lampModule.turnOff(device);
      break;
    default:
      throw new Error(`Неизвестная команда для лампы: ${command.command_type}`);
  }
};

const handleIrrigationCommand = async (device, command) => {
  const moduleName = device.module;
  const irrigationModule = require(`../modules/irrigation/${moduleName}`);

  if (!irrigationModule) {
    throw new Error(`Модуль ирригации "${moduleName}" не поддерживается.`);
  }

  switch (command.command_type) {
    case 'turnOn':
      await irrigationModule.turnOn(device);
      break;
    case 'setPower':
      if (!command.parameters || typeof command.parameters.power !== 'number') {
        throw new Error('Параметр "power" обязателен и должен быть числом для команды "setPower".');
      }
      await irrigationModule.setPower(device, command.parameters.power);
      break;
    case 'turnOff':
      await irrigationModule.turnOff(device);
      break;
    default:
      throw new Error(`Неизвестная команда для ирригации: ${command.command_type}`);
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
      await ventilationModule.turnOn(device);
      break;
    case 'setPower':
      if (!command.parameters || typeof command.parameters.power !== 'number') {
        throw new Error('Параметр "power" обязателен и должен быть числом для команды "setPower".');
      }
      await ventilationModule.setPower(device, command.parameters.power);
      break;
    case 'turnOff':
      await ventilationModule.turnOff(device);
      break;
    default:
      throw new Error(`Неизвестная команда для вентиляции: ${command.command_type}`);
  }
};

module.exports = { startCommandConsumer };
