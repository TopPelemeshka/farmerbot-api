// src/consumers/commandConsumer.js

const { getChannel } = require('../config/rabbitmq');
const Device = require('../models/device');
const Command = require('../models/command');
const interfacesConfig = require('../config/interfaces');
const SensorData = require('../models/sensorData');
const OperationHistory = require('../models/operationHistory');
const logger = require('../utils/logger');
const Photo = require('../models/photo');
const photoProcessor = require('../utils/photoProcessor');
const fs = require('fs');
const path = require('path');
const os = require('os');
const fetch = require('node-fetch');
const { pipeline } = require('stream/promises');
const { loadModuleHandlers } = require('../utils/loadModules'); // Импортируем новую утилиту
const { v4: uuidv4 } = require('uuid');
const maskData = require('../utils/maskData'); // Импортируем утилиту маскирования

const QUEUE_NAME = 'commands_queue';
const deviceCommandsMap = new Map();
const PREFETCH_COUNT = 10; // Можно оставить 10 или вернуть к 1, если наблюдаются проблемы


const deviceTypeToOperationTypeMap = {
  sensor: 'sensor',
  camera: 'camera',
  lamp: 'lamps',
  irrigation: 'irrigation',
  ventilation: 'ventilation',
  manipulator: 'manipulator',
  other: 'other'
};


/**
 * Сохраняет результат выполнения команды в OperationHistory.
 * Обрабатывает специфичные типы данных, такие как SensorData и Photo.
 * Маскирует чувствительные данные перед сохранением.
 * @param {Object | null} device - Объект устройства Sequelize или null, если устройство не найдено.
 * @param {Object} command - Объект команды из очереди.
 * @param {Object} result - Результат выполнения команды из модуля.
 * @param {boolean} success - Статус выполнения команды.
 */
async function saveOperationResult(device, command, result, success) {
    // Определяем ID устройства и тип операции, даже если устройство не найдено
    const deviceId = device ? device.id : command.device_id;
    const deviceType = device ? device.type : command.type || 'unknown';
    const operationType = deviceTypeToOperationTypeMap[deviceType] || 'other'; // Используем 'other' по умолчанию

    // --- МАСКИРОВАНИЕ ПЕРЕД СОХРАНЕНИЕМ И ЛОГИРОВАНИЕМ ---
    const maskedParameters = maskData(command.parameters || {});
    let statusDataToSave = result; // Данные, которые пойдут в БД (будут замаскированы ниже)
    const maskedResultForLog = maskData(result); // Замаскированный результат для логов
    // ---

    try {
        // ---- Дополнительная логика обработки результата (если нужна) ----
        if (success && device) { // Обработка фото/сенсоров только если device существует и команда успешна
            if (device.type === 'sensor' && command.command_type === 'getData') {
                 // Дополнительно сохраняем в SensorData
                 try {
                    const sensorDataValues = { device_id: device.id, timestamp: new Date() };
                    // Список известных полей в модели SensorData (кроме id, device_id, timestamp)
                    const allowedSensorKeys = ['temperature', 'humidity', 'co2', 'light_intensity', 'soil_moisture', 'soil_ph', 'pressure', 'oxygen', 'uv_index'];
                    for (const key in result) { // Используем оригинальный result для получения значений
                        // Проверяем, что ключ есть в списке и значение не undefined/null
                        if (allowedSensorKeys.includes(key) && result[key] !== undefined && result[key] !== null) {
                            sensorDataValues[key] = result[key];
                        }
                    }
                    // Сохраняем, только если есть хотя бы одно поле с данными
                    if (Object.keys(sensorDataValues).length > 2) { // >2 т.к. device_id и timestamp всегда есть
                         await SensorData.create(sensorDataValues);
                         logger.info(`[SAVE_HISTORY] Данные сенсора ${device.id} сохранены в SensorData.`);
                    } else {
                         logger.warn(`[SAVE_HISTORY] Результат getData для сенсора ${device.id} (${command.command_id}) не содержит известных полей данных.`);
                    }
                } catch (dbError) {
                    logger.error(`[SAVE_HISTORY] Ошибка при сохранении данных сенсора ${device.id} (${command.command_id}) в SensorData: ${dbError.message}`);
                    // Не прерываем основной процесс сохранения истории
                }
                statusDataToSave = result; // Сохраняем исходный результат в историю (будет замаскирован позже)

            } else if (device.type === 'camera' && command.command_type === 'getPhoto' && result?.path) {
                // Обрабатываем результат фото
                 try {
                    const tempFilePath = result.path;
                    if (!fs.existsSync(tempFilePath)) {
                       throw new Error(`Временный файл фото не найден: ${tempFilePath}`);
                    }

                    // Передаем НЕ замаскированные метаданные в photoProcessor, если они нужны там
                    const metadataToProcess = {
                         device_name: device.name,
                         device_location: device.location,
                         interface_type: device.interface_type,
                         ...(result.metadata || {})
                     };

                    const processedPhoto = await photoProcessor.processPhoto(
                        tempFilePath,
                        device.id,
                        metadataToProcess
                    );

                    // Удаляем временный файл
                    if (fs.existsSync(tempFilePath)) {
                      try {
                          fs.unlinkSync(tempFilePath);
                          logger.debug(`[SAVE_HISTORY] Удален временный файл фото: ${tempFilePath}`);
                      } catch (unlinkError) {
                          logger.warn(`[SAVE_HISTORY] Не удалось удалить временный файл ${tempFilePath}: ${unlinkError.message}`);
                      }
                    }

                    // Сохраняем информацию о фото в БД
                    const photoRecord = await Photo.create({
                        id: uuidv4(),
                        device_id: device.id,
                        command_id: command.command_id,
                        filename: processedPhoto.filename,
                        path: processedPhoto.path,
                        thumbnail_path: processedPhoto.thumbnail_path,
                        medium_path: processedPhoto.medium_path,
                        size: processedPhoto.size,
                        resolution: processedPhoto.resolution,
                        format: processedPhoto.format,
                        metadata: processedPhoto.metadata, // Metadata уже может содержать нечувствительные данные
                        timestamp: processedPhoto.timestamp || new Date()
                    });

                    // Для истории сохраняем ID созданной фотографии (нечувствительные данные)
                    statusDataToSave = { photo_id: photoRecord.id, filename: photoRecord.filename };
                    logger.info(`[SAVE_HISTORY] Фото для команды ${command.command_id} обработано и сохранено (ID: ${photoRecord.id}).`);
                } catch (photoError) {
                    logger.error(`[SAVE_HISTORY] Ошибка обработки фото для команды ${command.command_id}: ${photoError.message}`);
                    // Записываем ошибку обработки фото в историю
                    statusDataToSave = { error: `Ошибка обработки фото: ${photoError.message}` };
                    success = false; // Отмечаем операцию как неуспешную
                     // Попытка удалить временный файл, если он остался
                     if (result?.path && fs.existsSync(result.path)) {
                      try { fs.unlinkSync(result.path); logger.debug(`[SAVE_HISTORY] Удален временный файл фото (после ошибки): ${result.path}`); }
                      catch (e) { logger.warn(`[SAVE_HISTORY] Не удалось удалить временный файл ${result.path} (после ошибки): ${e.message}`); }
                    }
                }
            }
            // ... (другие типы, если нужно добавить специфичную логику сохранения) ...
        }
         // ---- Конец дополнительной логики ----

        // --- МАСКИРОВАНИЕ ПЕРЕД СОХРАНЕНИЕМ В ИСТОРИЮ ---
        const maskedStatusDataToSave = maskData(statusDataToSave);
        // ---

        const historyData = {
            id: uuidv4(),
            device_id: deviceId,
            operation_type: operationType,
            parameters: maskedParameters, // Сохраняем замаскированные параметры
            status_data: maskedStatusDataToSave, // Сохраняем замаскированный результат
            success: success,
            command_id: command.command_id,
            timestamp: new Date()
        };

        // Логируем перед сохранением (с замаскированными данными)
        logger.info(`[SAVE_HISTORY] Попытка сохранения для command_id: ${command.command_id}, device_id: ${deviceId}, success: ${success}`);
        logger.debug(`[SAVE_HISTORY] Данные для сохранения (замаскированные): ${JSON.stringify(historyData)}`);

        await OperationHistory.create(historyData);

        logger.info(`[SAVE_HISTORY] Успешно сохранена запись для command_id: ${command.command_id}`);

    } catch (historyError) {
        logger.error(`[SAVE_HISTORY] Ошибка при сохранении истории для command_id: ${command?.command_id}, device_id: ${deviceId}: ${historyError.message}`);
        // Логируем данные, которые не удалось сохранить (УЖЕ ЗАМАСКИРОВАННЫЕ ВЕРСИИ)
        logger.error(`[SAVE_HISTORY] Данные (замаскированные): ${JSON.stringify({
            device_id: deviceId,
            operation_type: operationType,
            parameters: maskedParameters,
            status_data: maskData(result), // Маскируем еще раз на всякий случай
            success: success,
            command_id: command?.command_id
           })}`);
        // Важно: Не пробрасываем ошибку сохранения истории дальше
    }
}


/**
 * Функция для запуска потребителя команд
 */
const startCommandConsumer = async () => {
  try {
    const channel = getChannel();
    await channel.assertQueue(QUEUE_NAME, { durable: true });
    channel.prefetch(PREFETCH_COUNT);
    logger.info(`Потребитель команд запущен, ожидание сообщений в очереди: ${QUEUE_NAME}`);

    channel.consume(QUEUE_NAME, async (msg) => {
      if (msg !== null) {
        let command;
        let deviceId;
        try {
          command = JSON.parse(msg.content.toString());
          deviceId = command.device_id;

          // --- МАСКИРУЕМ ПАРАМЕТРЫ ПЕРЕД ЛОГИРОВАНИЕМ ---
          const maskedParamsForLog = maskData(command.parameters || {});
          logger.info(`Получена команда: ID=${command.command_id}, DeviceID=${deviceId}, Type=${command.command_type}, Params(masked): ${JSON.stringify(maskedParamsForLog)}`);
          // ---

          if (!deviceId) {
            logger.error(`Ошибка: команда ${command.command_id} не содержит device_id`);
            channel.ack(msg);
            return;
          }
           if (!command.command_id) {
              logger.error(`Ошибка: команда для устройства ${deviceId} не содержит command_id`);
              command.command_id = uuidv4(); // Генерируем временный ID для логов
              // Пытаемся записать ошибку в историю, если есть deviceId
              await saveOperationResult(null, command, { error: "Команда не содержит command_id" }, false);
              channel.ack(msg);
              return;
          }

          const processCommand = async () => {
            let device = null; // Инициализируем null
            let result = null;
            let success = false;

            try {
              device = await Device.findByPk(deviceId);
              if (!device) {
                // Эта ошибка будет обработана в finally
                throw new Error(`Устройство с ID ${deviceId} не найдено.`);
              }

              if (!device.is_active) {
                logger.warn(`Устройство ${device.id} неактивно. Команда ${command.command_id} пропущена.`);
                await Command.update({ status: 'failed' }, { where: { command_id: command.command_id } });
                result = { error: 'Устройство неактивно, команда пропущена.' };
                success = false;
                // Запись в историю будет в finally
                return; // Завершаем выполнение команды
              }

              const { type, module, interface_type, interface_config, port } = device;
              const globalInterfaceConfig = interfacesConfig.getInterfaceGlobalConfig(interface_type);
              const moduleHandlers = loadModuleHandlers(type, module);

              if (!moduleHandlers) {
                throw new Error(`Не удалось загрузить обработчики для модуля ${type}/${module}`);
              }

              const commandDefinition = moduleHandlers[command.command_type];
              if (!commandDefinition || typeof commandDefinition.handler !== 'function') {
                throw new Error(`Команда "${command.command_type}" не найдена или не является функцией в модуле ${type}/${module}.`);
              }

              const interfaceInfo = { type: interface_type, config: interface_config || {}, global_config: globalInterfaceConfig, port };

              // Вызываем обработчик
              result = await commandDefinition.handler(device, command.parameters || {}, interfaceInfo);
              success = true; // Успех, если нет исключений

              // --- ЛОГИРУЕМ ЗАМАСКИРОВАННЫЙ РЕЗУЛЬТАТ ---
              const maskedResultForLog = maskData(result);
              logger.info(`Команда "${command.command_type}" (ID: ${command.command_id}) выполнена для устройства ID=${device.id}. Результат(masked): ${JSON.stringify(maskedResultForLog)}`);
              // ---

              // Обновляем статус Command
              await Command.update(
                { status: 'executed', executed_at: new Date() },
                { where: { command_id: command.command_id } }
              );

            } catch (error) {
              // Обработка ошибок выполнения команды
              logger.error(`Ошибка при выполнении команды ${command.command_id} для устройства ${deviceId}: ${error.message}`);
              success = false;
              result = { error: error.message }; // Сохраняем ТОЛЬКО сообщение об ошибке
              // Обновляем статус Command на failed, если команда существует
              if (command.command_id) {
                   try {
                       await Command.update(
                           { status: 'failed' },
                           { where: { command_id: command.command_id } }
                       );
                   } catch (updateError) {
                        logger.error(`Ошибка при обновлении статуса команды ${command.command_id} на failed: ${updateError.message}`);
                   }
              }
            } finally {
              // Гарантированно сохраняем результат в историю
              // saveOperationResult сама маскирует данные перед сохранением в БД
              await saveOperationResult(
                  device,
                  command,
                  result, // Передаем результат или объект ошибки
                  success
              );
            }
          }; // Конец processCommand

          // --- Логика цепочки промисов ---
          let devicePromise = deviceCommandsMap.get(deviceId) || Promise.resolve();
          devicePromise = devicePromise
            .then(() => processCommand()) // Запускаем обработку
            .catch(error => { // Ловим ошибки, которые могли возникнуть вне try/catch в processCommand
              logger.error(`Неперехваченная ошибка в цепочке промисов для устр-ва ${deviceId} (cmd: ${command?.command_id}): ${error.message}`);
            })
            .finally(() => { // Выполняется всегда после завершения processCommand
              if (deviceCommandsMap.get(deviceId) === devicePromise) {
                deviceCommandsMap.delete(deviceId); // Удаляем промис из карты, если он последний
                logger.debug(`Промис для устройства ${deviceId} завершен и удален из карты.`);
              } else {
                 logger.debug(`Промис для устройства ${deviceId} завершен, но в карте уже новый промис.`);
              }
            });
          deviceCommandsMap.set(deviceId, devicePromise); // Обновляем карту новым промисом
          // --- Конец логики цепочки промисов ---

          channel.ack(msg); // Подтверждаем сообщение сразу после постановки в очередь обработки
        } catch (error) { // Обработка ошибок парсинга JSON или начальных проверок
          logger.error(`Критическая ошибка при обработке сообщения (command_id: ${command?.command_id}): ${error.message}`);
           // Логируем исходное сообщение, если оно есть, чтобы не потерять данные
          if (msg?.content) {
              logger.error(`Содержимое сообщения, вызвавшего ошибку: ${msg.content.toString()}`);
          }
          if (msg) channel.ack(msg); // Подтверждаем сообщение, чтобы не блокировать очередь
        }
      }
    }, { noAck: false }); // noAck: false для ручного подтверждения
  } catch (error) {
    logger.error(`Ошибка потребителя команд RabbitMQ: ${error.message}`);
    // Здесь можно добавить логику перезапуска или оповещения
  }
};

module.exports = { startCommandConsumer };