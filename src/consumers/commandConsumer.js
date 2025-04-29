// src/consumers/commandConsumer.js

const { getChannel } = require('../config/rabbitmq');
const Device = require('../models/device');
const Command = require('../models/command');
const commandsConfig = require('../config/commands'); // Импортируем конфигурацию команд
const interfacesConfig = require('../config/interfaces'); // Импортируем конфигурацию интерфейсов
const SensorData = require('../models/sensorData'); // Не забудьте импортировать модель
const OperationHistory = require('../models/operationHistory');
const logger = require('../utils/logger'); // Импортируем логгер
const Photo = require('../models/photo');
const photoProcessor = require('../utils/photoProcessor');
const fs = require('fs');
const path = require('path');
const os = require('os');
const fetch = require('node-fetch');
const { pipeline } = require('stream/promises');

const QUEUE_NAME = 'commands_queue';

// Карта для хранения промисов выполнения команд для каждого устройства
// Ключ: ID устройства, значение: Promise последней запущенной команды
const deviceCommandsMap = new Map();

// Увеличиваем количество одновременно получаемых сообщений
const PREFETCH_COUNT = 10;

/**
 * Функция для запуска потребителя команд
 */
const startCommandConsumer = async () => {
  try {
    const channel = getChannel();
    await channel.assertQueue(QUEUE_NAME, { durable: true });
    
    // Увеличиваем prefetch до 10, чтобы получать больше сообщений одновременно
    channel.prefetch(PREFETCH_COUNT);

    logger.info(`Потребитель команд запущен, ожидание сообщений в очереди: ${QUEUE_NAME}`);

    channel.consume(QUEUE_NAME, async (msg) => {
      if (msg !== null) {
        let command;
        try {
          command = JSON.parse(msg.content.toString());
          logger.info(`Получена команда: ${JSON.stringify(command)}`);

          // Проверка наличия device_id в команде
          if (!command.device_id) {
            logger.error('Ошибка: команда не содержит device_id');
            channel.ack(msg); // Подтверждаем обработку сообщения, даже если оно некорректно
            return;
          }

          // Запускаем обработку команды, но делаем это через Map для параллельного выполнения
          // для разных устройств и последовательного выполнения для одного устройства
          const deviceId = command.device_id;

          // Функция для обработки команды
          const processCommand = async () => {
            try {
              // Получение устройства
              const device = await Device.findByPk(deviceId);
              if (!device) {
                throw new Error(`Устройство с ID ${deviceId} не найдено.`);
              }

              // Проверка активности устройства
              if (!device.is_active) {
                logger.warn(`Устройство ${device.id} неактивно. Команда пропущена.`);
                // Обновление статуса команды как неудачной
                await Command.update(
                  { status: 'failed' },
                  { where: { command_id: command.command_id } }
                );
                // Запись в историю о пропуске команды из-за неактивности
                await OperationHistory.create({
                  device_id: device.id,
                  operation_type: device.type === 'other' ? 'other' : (device.type || 'unknown'), // Определяем тип операции
                  parameters: command.parameters,
                  status_data: { error: 'Устройство неактивно, команда пропущена.' },
                  success: false,
              });
                return;
              }

              // Получение типа устройства и модуля
              const { type, module, interface_type, interface_config, port } = device;

              // Получение глобальной конфигурации интерфейса
              const globalInterfaceConfig = interfacesConfig.getInterfaceGlobalConfig(interface_type);
              
              // Проверка допустимости команды (ПРОПУСКАЕМ для типа 'other')
              if (type !== 'other') {
                const allowedCommands = commandsConfig[type]?.commands || [];
                if (!allowedCommands.includes(command.command_type)) {
                  // Эта ошибка теперь будет генерироваться только для стандартных типов
                  throw new Error(`Команда "${command.command_type}" недопустима для устройства типа "${type}".`);
                }
              }

              // Добавляем информацию об интерфейсе в команду
              command.interface = {
                type: interface_type,
                config: interface_config || {},
                global_config: globalInterfaceConfig,
                port
              };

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
                  await handleManipulatorCommand(device, command);
                  break;
                case 'other':
                  await handleOtherCommand(device, command);
                  break;
                default:
                  throw new Error(`Неизвестный тип устройства: ${type}`);
              }

              // Обновление статуса команды в базе данных
              await Command.update(
                { status: 'executed', executed_at: new Date() },
                { where: { command_id: command.command_id } }
              );

              logger.info(`Команда "${command.command_type}" выполнена для устройства ID=${device.id}.`);
            } catch (error) {
              logger.error(`Ошибка при выполнении команды для устройства ${deviceId}: ${error.message}`);
              // Обновление статуса команды как неудачной
              await Command.update(
                { status: 'failed' },
                { where: { command_id: command.command_id } }
              );
               // Записываем ошибку в OperationHistory только если она еще не была записана (например, из-за неактивности)
               if (error.message !== 'Устройство неактивно, команда пропущена.') {
                await OperationHistory.create({
                    device_id: deviceId, // Используем deviceId, так как device может быть null
                    operation_type: command.type === 'other' ? 'other' : (command.type || 'unknown'), // Определяем тип операции
                    parameters: command.parameters,
                    status_data: { error: error.message },
                    success: false,
                });
              }
            }
          };

          // Получаем текущий промис для устройства или создаем новый
          let devicePromise = deviceCommandsMap.get(deviceId) || Promise.resolve();
          
          // Добавляем новую команду в "цепочку" промисов для этого устройства
          devicePromise = devicePromise
            .then(() => processCommand())
            .catch(error => {
              logger.error(`Ошибка в цепочке промисов для устройства ${deviceId}: ${error.message}`);
            })
            .finally(() => {
              // Если это была последняя команда для устройства, удаляем запись из Map
              if (deviceCommandsMap.get(deviceId) === devicePromise) {
                deviceCommandsMap.delete(deviceId);
              }
            });
          
          // Обновляем Map с промисом для этого устройства
          deviceCommandsMap.set(deviceId, devicePromise);
          
          // Подтверждаем получение сообщения сразу после добавления его в цепочку
          // Это позволяет сразу получать следующие сообщения из очереди
          channel.ack(msg);
        } catch (error) {
          logger.error(`Ошибка при обработке сообщения: ${error.message}`);
          // Подтверждаем сообщение даже в случае ошибки, чтобы не блокировать очередь
          channel.ack(msg);
        }
      }
    });
  } catch (error) {
    logger.error(`Ошибка потребителя команд: ${error.message}`);
  }
};

// Обработчики команд для разных типов устройств

/**
 * Обработчик команд для устройств типа 'other'
 */
const handleOtherCommand = async (device, command) => {
  const moduleName = device.module;
  const commandName = command.command_type; // Имя команды = имя функции в модуле

  try {
    // Путь к модулю
    const modulePath = path.join(__dirname, `../modules/other/${moduleName}.js`);

    // Проверяем существование файла модуля
    if (!fs.existsSync(modulePath)) {
      throw new Error(`Модуль "${moduleName}" для типа "other" не найден по пути ${modulePath}.`);
    }

    // Загружаем модуль
    const otherModule = require(modulePath);

    // Проверяем, экспортирует ли модуль функцию с нужным именем
    if (typeof otherModule[commandName] !== 'function') {
      throw new Error(`Модуль "${moduleName}" не экспортирует функцию "${commandName}".`);
    }

    // Выполняем команду, передавая параметры
    // В custom-команду передаем параметры из команды API
    const result = await otherModule[commandName](device, command.parameters || {}, command.interface);
    logger.info(`Выполнена команда "${commandName}" для устройства "other" (ID: ${device.id}). Результат: ${JSON.stringify(result)}`);

    // Сохранение успешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'other', // Используем новый тип
      parameters: command.parameters,
      status_data: result, // Сохраняем результат выполнения команды
      success: true,
      command_id: command.command_id, // Добавляем ID команды
    });

  } catch (error) {
    logger.error(`Ошибка при выполнении команды "${commandName}" для устройства "other" (ID: ${device.id}): ${error.message}`);

    // Сохранение неуспешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'other',
      parameters: command.parameters,
      status_data: { error: error.message },
      success: false,
      command_id: command.command_id, // Добавляем ID команды
    });

    throw error; // Пробрасываем ошибку дальше, чтобы обновить статус Command
  }
};

const handleSensorCommand = async (device, command) => {
  const moduleName = device.module;
  const sensorModule = require(`../modules/sensor/${moduleName}`);

  if (command.command_type === 'getStatus') {
    // Обрабатываем команду getStatus
    try {
      if (!sensorModule || typeof sensorModule.getStatus !== 'function') {
        // Если метод не реализован, используем метод getData
        if (!sensorModule || typeof sensorModule.getData !== 'function') {
          throw new Error(`Модуль сенсора "${moduleName}" не поддерживает методы getStatus или getData.`);
        }
        
        logger.info(`Метод getStatus не найден, используем getData для устройства ID=${device.id}`);
        const data = await sensorModule.getData(device, command.interface);
        logger.info(`Получены данные с сенсора (ID: ${device.id}): ${JSON.stringify(data)}`);
        
        // Сохранение успешной операции в истории с данными статуса
        await OperationHistory.create({
          device_id: device.id,
          operation_type: 'sensor',
          parameters: command.parameters,
          status_data: data, // Сохраняем данные в status_data
          success: true,
        });
      } else {
        // Вызываем метод getStatus
        const status = await sensorModule.getStatus(device, command.interface);
        logger.info(`Получен статус сенсора (ID: ${device.id}): ${JSON.stringify(status)}`);
        
        // Сохранение успешной операции в истории
        await OperationHistory.create({
          device_id: device.id,
          operation_type: 'sensor',
          parameters: command.parameters,
          status_data: status, // Сохраняем статус в отдельное поле
          success: true,
        });
      }
    } catch (error) {
      logger.error(`Ошибка при получении статуса сенсора ${device.id}: ${error.message}`);
      
      // Сохранение неуспешной операции в истории
      await OperationHistory.create({
        device_id: device.id,
        operation_type: 'sensor',
        parameters: command.parameters,
        status_data: { error: error.message },
        success: false,
      });
      
      throw error;
    }
    
    return;
  }

  // Обработка стандартной команды getData
  if (!sensorModule || typeof sensorModule.getData !== 'function') {
    throw new Error(`Модуль сенсора "${moduleName}" не поддерживает или отсутствует функция getData.`);
  }

  try {
    // Передаем в модуль информацию об устройстве и его интерфейсе
    const data = await sensorModule.getData(device, command.interface);
    logger.info(`Данные с сенсора (ID: ${device.id}): ${JSON.stringify(data)}`);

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

    // Сохранение успешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'sensor',
      parameters: command.parameters,
      status_data: data, // Сохраняем данные в status_data
      success: true,
    });

    logger.info(`Данные с сенсора ${device.id} успешно сохранены.`);
  } catch (error) {
    logger.error(`Ошибка при обработке данных сенсора ${device.id}: ${error.message}`);

    // Сохранение неуспешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'sensor',
      parameters: command.parameters,
      status_data: { error: error.message },
      success: false,
    });

    throw error;
  }
};

const handleCameraCommand = async (device, command) => {
  const moduleName = device.module;
  let cameraModule;
  
  // Определяем, какой модуль использовать в зависимости от типа интерфейса
  if (device.interface_type === 'RaspberryPiCamera') {
    try {
      cameraModule = require(`../modules/camera/raspberryPiCamera`);
      logger.info(`Используется модуль камеры Raspberry Pi для устройства ID=${device.id}`);
    } catch (error) {
      logger.error(`Модуль камеры для Raspberry Pi не найден: ${error.message}`);
      throw new Error(`Модуль камеры для Raspberry Pi не найден.`);
    }
  } else {
    try {
      cameraModule = require(`../modules/camera/${moduleName}`);
      logger.info(`Используется модуль камеры "${moduleName}" для устройства ID=${device.id}`);
    } catch (error) {
      logger.error(`Модуль камеры "${moduleName}" не найден: ${error.message}`);
      throw new Error(`Модуль камеры "${moduleName}" не найден.`);
    }
  }

  if (command.command_type === 'getStatus') {
    try {
      // Проверяем наличие метода getStatus
      if (!cameraModule || typeof cameraModule.getStatus !== 'function') {
        logger.warn(`Метод getStatus не реализован в модуле камеры "${moduleName}". Используем проверку подключения.`);
        
        // Простая проверка доступности - пытаемся запросить фото, но не сохраняем результат
        if (typeof cameraModule.getPhoto === 'function') {
          try {
            const photoInfo = await cameraModule.getPhoto(device, command.interface);
            logger.info(`Камера ${device.id} доступна.`);
            
            // Сохранение успешной операции в истории
            await OperationHistory.create({
              device_id: device.id,
              operation_type: 'camera',
              parameters: command.parameters,
              status_data: { 
                is_active: true, 
                last_photo: photoInfo 
              },
              success: true,
            });
          } catch (error) {
            logger.error(`Камера ${device.id} недоступна: ${error.message}`);
            
            // Сохранение неуспешной операции в истории
            await OperationHistory.create({
              device_id: device.id,
              operation_type: 'camera',
              parameters: command.parameters,
              status_data: { 
                is_active: false, 
                error: error.message 
              },
              success: false,
            });
            
            throw error;
          }
        } else {
          throw new Error(`Модуль камеры "${moduleName}" не поддерживает методы getStatus или getPhoto.`);
        }
      } else {
        // Вызываем метод getStatus
        const status = await cameraModule.getStatus(device, command.interface);
        logger.info(`Получен статус камеры (ID: ${device.id}): ${JSON.stringify(status)}`);
        
        // Сохранение успешной операции в истории
        await OperationHistory.create({
          device_id: device.id,
          operation_type: 'camera',
          parameters: command.parameters,
          status_data: status, // Сохраняем статус в отдельное поле
          success: true,
        });
      }
    } catch (error) {
      logger.error(`Ошибка при получении статуса камеры ${device.id}: ${error.message}`);
      
      // Сохранение неуспешной операции в истории
      await OperationHistory.create({
        device_id: device.id,
        operation_type: 'camera',
        parameters: command.parameters,
        status_data: { error: error.message },
        success: false,
      });
      
      throw error;
    }
    
    return;
  }

  // Обработка команды getPhoto
  if (!cameraModule || typeof cameraModule.getPhoto !== 'function') {
    throw new Error(`Модуль камеры "${moduleName}" не поддерживает или отсутствует функция getPhoto.`);
  }

  try {
    // Передаем в модуль информацию об устройстве и его интерфейсе
    const photoResult = await cameraModule.getPhoto(device, command.interface);
    logger.info(`Фото с камеры (ID: ${device.id}): ${JSON.stringify(photoResult)}`);
    
    // Обрабатываем результат для сохранения фото
    let photoData;
    let tempFilePath;
    
    // Проверяем, как модуль камеры вернул данные фотографии
    if (photoResult.buffer) {
      // Если модуль вернул буфер с данными
      photoData = photoResult.buffer;
    } else if (photoResult.path && fs.existsSync(photoResult.path)) {
      // Если модуль вернул путь к файлу
      tempFilePath = photoResult.path;
    } else if (photoResult.url) {
      // Если модуль вернул URL для скачивания (например, для сетевых камер)
      tempFilePath = path.join(os.tmpdir(), `temp_photo_${Date.now()}.jpg`);
      const response = await fetch(photoResult.url);
      if (!response.ok) {
        throw new Error(`Ошибка при скачивании фото: ${response.statusText}`);
      }
      
      // Сохраняем во временный файл
      await pipeline(
        response.body,
        fs.createWriteStream(tempFilePath)
      );
    } else {
      throw new Error('Модуль камеры не вернул данные фотографии в поддерживаемом формате');
    }
    
    // Обрабатываем и сохраняем фотографию
    const processedPhoto = await photoProcessor.processPhoto(
      photoData || tempFilePath,
      device.id,
      {
        device_name: device.name,
        device_location: device.location,
        interface_type: device.interface_type,
        ...photoResult.metadata // Дополнительные метаданные от модуля камеры
      }
    );
    
    // Если использовался временный файл, удаляем его
    if (tempFilePath && tempFilePath !== photoResult.path) {
      fs.unlinkSync(tempFilePath);
    }
    
    // Сохраняем информацию о фото в базе данных
    const photoRecord = await Photo.create({
      ...processedPhoto,
      device_id: device.id,
      command_id: command.command_id
    });
    
    // Добавляем информацию о созданной фотографии в данные статуса
    const photoInfo = {
      photo_id: photoRecord.id,
      filename: photoRecord.filename,
      path: photoRecord.path,
      thumbnail_path: photoRecord.thumbnail_path,
      resolution: photoRecord.resolution,
      timestamp: photoRecord.timestamp,
      size: photoRecord.size
    };
    
    // Сохранение успешной операции в истории с данными о фото
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'camera',
      parameters: command.parameters,
      status_data: {
        ...photoResult,
        photo_record: photoInfo
      },
      success: true,
    });
  } catch (error) {
    logger.error(`Ошибка при получении фото с камеры ${device.id}: ${error.message}`);
    
    // Сохранение неуспешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'camera',
      parameters: command.parameters,
      status_data: { error: error.message },
      success: false,
    });
    
    throw error;
  }
};

const handleLampCommand = async (device, command) => {
  const moduleName = device.module;
  const lampModule = require(`../modules/lamp/${moduleName}`);

  if (!lampModule) {
    throw new Error(`Модуль лампы "${moduleName}" не поддерживается.`);
  }

  try {
    if (command.command_type === 'getStatus') {
      try {
        if (typeof lampModule.getStatus === 'function') {
          // Вызываем метод getStatus если он существует
          const status = await lampModule.getStatus(device, command.interface);
          logger.info(`Получен статус лампы (ID: ${device.id}): ${JSON.stringify(status)}`);
          
          // Сохранение в историю операций с полем status_data
          await OperationHistory.create({
            device_id: device.id,
            operation_type: 'lamps',
            parameters: command.parameters,
            status_data: status, // Сохраняем статус в отдельное поле
            success: true,
          });
        } else {
          logger.warn(`Метод getStatus не реализован в модуле лампы "${moduleName}".`);
          
          // Сохраняем базовую информацию
          await OperationHistory.create({
            device_id: device.id,
            operation_type: 'lamps',
            parameters: command.parameters,
            status_data: { // Сохраняем базовый статус в отдельное поле
              is_active: device.is_active,
              power: device.performance || 100
            },
            success: true,
          });
        }
      } catch (error) {
        logger.error(`Ошибка при получении статуса лампы ${device.id}: ${error.message}`);
        
        // Сохранение неуспешной операции в истории
        await OperationHistory.create({
          device_id: device.id,
          operation_type: 'lamps',
          parameters: command.parameters,
          status_data: { error: error.message },
          success: false,
        });
        
        throw error;
      }
      
      return;
    }

    // Обработка других команд
    let operationResult = {};
    
    switch (command.command_type) {
      case 'turnOn':
        const power = command.parameters && command.parameters.power ? command.parameters.power : 100;
        // Передаем в модуль информацию об устройстве и его интерфейсе
        const onResult = await lampModule.turnOn(device, power, command.interface);
        logger.info(`Лампа ${device.id} включена с мощностью ${power}% через интерфейс ${device.interface_type}.`);
        operationResult = { is_active: true, power, ...onResult };
        break;
      case 'turnOff':
        // Передаем в модуль информацию об устройстве и его интерфейсе
        const offResult = await lampModule.turnOff(device, command.interface);
        logger.info(`Лампа ${device.id} выключена через интерфейс ${device.interface_type}.`);
        operationResult = { is_active: false, ...offResult };
        break;
      default:
        throw new Error(`Неизвестная команда для лампы: ${command.command_type}`);
    }

    // Сохранение успешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'lamps',
      parameters: command.parameters,
      status_data: operationResult, // Сохраняем результат операции
      success: true,
    });
  } catch (error) {
    logger.error(`Ошибка при выполнении команды для лампы ID=${device.id}: ${error.message}`);
    
    // Сохранение неуспешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'lamps',
      parameters: command.parameters,
      status_data: { error: error.message },
      success: false,
    });
    
    throw error;
  }
};

const handleIrrigationCommand = async (device, command) => {
  const moduleName = device.module;
  const irrigationModule = require(`../modules/irrigation/${moduleName}`);

  if (!irrigationModule) {
    throw new Error(`Модуль ирригации "${moduleName}" не поддерживается.`);
  }

  try {
    if (command.command_type === 'getStatus') {
      try {
        if (typeof irrigationModule.getStatus === 'function') {
          // Вызываем метод getStatus если он существует
          const status = await irrigationModule.getStatus(device, command.interface);
          logger.info(`Получен статус системы полива (ID: ${device.id}): ${JSON.stringify(status)}`);
          
          // Сохранение в историю операций с полем status_data
          await OperationHistory.create({
            device_id: device.id,
            operation_type: 'irrigation',
            parameters: command.parameters,
            status_data: status, // Сохраняем статус в отдельное поле
            success: true,
          });
        } else {
          logger.warn(`Метод getStatus не реализован в модуле полива "${moduleName}".`);
          
          // Сохраняем базовую информацию
          await OperationHistory.create({
            device_id: device.id,
            operation_type: 'irrigation',
            parameters: command.parameters,
            status_data: { // Сохраняем базовый статус в отдельное поле
              is_active: device.is_active,
              performance: device.performance || 600 // мл/мин
            },
            success: true,
          });
        }
      } catch (error) {
        logger.error(`Ошибка при получении статуса системы полива ${device.id}: ${error.message}`);
        
        // Сохранение неуспешной операции в истории
        await OperationHistory.create({
          device_id: device.id,
          operation_type: 'irrigation',
          parameters: command.parameters,
          status_data: { error: error.message },
          success: false,
        });
        
        throw error;
      }
      
      return;
    }

    // Обработка других команд
    let operationResult = {};
    
    switch (command.command_type) {
      case 'turnOn':
        // Передаем в модуль информацию об устройстве и его интерфейсе
        const onResult = await irrigationModule.turnOn(device, command.interface);
        logger.info(`Ирригация ${device.id} включена через интерфейс ${device.interface_type}.`);
        operationResult = { is_active: true, ...onResult };
        break;
      case 'turnOff':
        // Передаем в модуль информацию об устройстве и его интерфейсе
        const offResult = await irrigationModule.turnOff(device, command.interface);
        logger.info(`Ирригация ${device.id} выключена через интерфейс ${device.interface_type}.`);
        operationResult = { is_active: false, ...offResult };
        break;
      case 'waterVolume':
        // Передаем в модуль информацию об устройстве и его интерфейсе
        const volume = command.parameters.volume;
        const waterResult = await irrigationModule.waterVolume(device, volume, command.interface);
        logger.info(`Ирригация ${device.id} запущена с объёмом воды ${volume} мл через интерфейс ${device.interface_type}.`);
        operationResult = { is_active: true, volume, ...waterResult };
        break;
      default:
        throw new Error(`Неизвестная команда для полива: ${command.command_type}`);
    }

    // Сохранение успешной операции
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'irrigation',
      parameters: command.parameters,
      status_data: operationResult, // Сохраняем результат операции
      success: true,
    });
  } catch (error) {
    logger.error(`Ошибка при выполнении команды ирригации для устройства ID=${device.id}: ${error.message}`);

    // Сохранение неуспешной операции
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'irrigation',
      parameters: command.parameters,
      status_data: { error: error.message },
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

  try {
    if (command.command_type === 'getStatus') {
      try {
        if (typeof ventilationModule.getStatus === 'function') {
          // Вызываем метод getStatus если он существует
          const status = await ventilationModule.getStatus(device, command.interface);
          logger.info(`Получен статус вентиляции (ID: ${device.id}): ${JSON.stringify(status)}`);
          
          // Сохранение в историю операций с полем status_data
          await OperationHistory.create({
            device_id: device.id,
            operation_type: 'ventilation',
            parameters: command.parameters,
            status_data: status, // Сохраняем статус в отдельное поле
            success: true,
          });
        } else {
          logger.warn(`Метод getStatus не реализован в модуле вентиляции "${moduleName}".`);
          
          // Сохраняем базовую информацию
          await OperationHistory.create({
            device_id: device.id,
            operation_type: 'ventilation',
            parameters: command.parameters,
            status_data: { // Сохраняем базовый статус в отдельное поле
              is_active: device.is_active,
              power: device.performance || 100
            },
            success: true,
          });
        }
      } catch (error) {
        logger.error(`Ошибка при получении статуса вентиляции ${device.id}: ${error.message}`);
        
        // Сохранение неуспешной операции в истории
        await OperationHistory.create({
          device_id: device.id,
          operation_type: 'ventilation',
          parameters: command.parameters,
          status_data: { error: error.message },
          success: false,
        });
        
        throw error;
      }
      
      return;
    }

    // Обработка других команд
    let operationResult = {};
    
    switch (command.command_type) {
      case 'turnOn':
        const power = command.parameters && command.parameters.power ? command.parameters.power : 100;
        // Передаем в модуль информацию об устройстве и его интерфейсе
        const onResult = await ventilationModule.turnOn(device, power, command.interface);
        logger.info(`Вентиляция ${device.id} включена с мощностью ${power}% через интерфейс ${device.interface_type}.`);
        operationResult = { is_active: true, power, ...onResult };
        break;
      case 'turnOff':
        // Передаем в модуль информацию об устройстве и его интерфейсе
        const offResult = await ventilationModule.turnOff(device, command.interface);
        logger.info(`Вентиляция ${device.id} выключена через интерфейс ${device.interface_type}.`);
        operationResult = { is_active: false, ...offResult };
        break;
      default:
        throw new Error(`Неизвестная команда для вентиляции: ${command.command_type}`);
    }

    // Сохранение успешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'ventilation',
      parameters: command.parameters,
      status_data: operationResult, // Сохраняем результат операции
      success: true,
    });
  } catch (error) {
    logger.error(`Ошибка при выполнении команды вентиляции для устройства ID=${device.id}: ${error.message}`);
    
    // Сохранение неуспешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'ventilation',
      parameters: command.parameters,
      status_data: { error: error.message },
      success: false,
    });
    
    throw error;
  }
};

const handleManipulatorCommand = async (device, command) => {
  const moduleName = device.module;
  const manipulatorModule = require(`../modules/manipulator/${moduleName}`);

  if (!manipulatorModule) {
    throw new Error(`Модуль манипулятора "${moduleName}" не поддерживается.`);
  }

  if (command.command_type === 'getStatus') {
    if (typeof manipulatorModule.getStatus === 'function') {
      // Вызываем метод getStatus если он существует
      const status = await manipulatorModule.getStatus(device, command.interface);
      logger.info(`Получен статус манипулятора (ID: ${device.id}): ${JSON.stringify(status)}`);
    } else {
      logger.warn(`Метод getStatus не реализован в модуле манипулятора "${moduleName}".`);
    }
    
    // Сохранение успешной операции в истории
    await OperationHistory.create({
      device_id: device.id,
      operation_type: 'manipulator',
      parameters: command.parameters,
      success: true,
    });
  } else {
    logger.warn(`Команда "${command.command_type}" для манипулятора пока не реализована.`);
  }
};

module.exports = { startCommandConsumer };