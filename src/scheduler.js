// src/scheduler.js

const cron = require('node-cron');
const Schedule = require('./models/schedule');
const { Op } = require('sequelize');
const Device = require('./models/device');
const ApiKey = require('./models/apiKey');
const { sendCommand } = require('./producers/sendCommand');
const OperationHistory = require('./models/operationHistory');
const retentionManager = require('./utils/retentionManager');
const logger = require('./utils/logger');
const commandsConfig = require('./config/commands');
const diskSpaceManager = require('./utils/diskSpaceManager');
const { createNotification } = require('./services/notificationService');
const configLoader = require('./utils/configLoader');
const { DEFAULT_ENGINE_SETTINGS } = require('./utils/engineConfigManager');

const API_KEY_EXPIRATION_DAYS = 360; // Дней до "устаревания" ключа

// Карта типов операций для поиска в истории
const deviceTypeToOperationTypeMap = {
  sensor: 'sensor', camera: 'camera', lamp: 'lamps', irrigation: 'irrigation',
  ventilation: 'ventilation', manipulator: 'manipulator', other: 'other'
};

/**
 * Проверяет, нужно ли выполнить опрос для устройства.
 * @param {Device} device - Экземпляр модели Device.
 * @param {'status' | 'data'} pollType - Тип опроса ('status' или 'data').
 * @returns {Promise<boolean>} - true, если опрос требуется.
 */
async function shouldPoll(device, pollType) {
  const now = Date.now();
  let intervalMinutes = null;
  let lastPollTimestamp = null;
  const engineConfig = configLoader.loadConfig('engine', DEFAULT_ENGINE_SETTINGS);

  if (pollType === 'status') {
    intervalMinutes = device.status_poll_interval_minutes ?? (engineConfig.globalStatusPollIntervalMinutes || 30);
    const lastOp = await OperationHistory.findOne({
         where: { device_id: device.id, status_data: { [Op.ne]: null } },
         order: [['timestamp', 'DESC']],
         attributes: ['timestamp']
    });
    lastPollTimestamp = lastOp?.timestamp;
    logger.debug(`[PollCheck][Status] ID=${device.id}: Interval=${intervalMinutes}m. Last poll=${lastPollTimestamp ? lastPollTimestamp.toISOString() : 'never'}`);

  } else if (pollType === 'data' && device.type === 'sensor') {
    intervalMinutes = device.data_poll_interval_minutes ?? (engineConfig.globalDataPollIntervalMinutes || 5);
    const lastOp = await OperationHistory.findOne({
         where: { device_id: device.id, operation_type: 'sensor', success: true },
         order: [['timestamp', 'DESC']],
         attributes: ['timestamp']
    });
    lastPollTimestamp = lastOp?.timestamp;
     logger.debug(`[PollCheck][Data] ID=${device.id}: Interval=${intervalMinutes}m. Last poll=${lastPollTimestamp ? lastPollTimestamp.toISOString() : 'never'}`);
  } else {
    return false; // Не тот тип опроса или не сенсор для data
  }

  if (intervalMinutes === null || intervalMinutes <= 0) {
      logger.warn(`[PollCheck][${pollType}] ID=${device.id}: Некорректный интервал (${intervalMinutes}). Опрос не будет выполнен.`);
      return false; // Если интервал некорректен (например, 0 или отрицательный), не опрашиваем
  }


  if (!lastPollTimestamp) {
     logger.debug(`[PollCheck][${pollType}] ID=${device.id}: Первая проверка, нужно опросить.`);
    return true;
  }

  const intervalMs = intervalMinutes * 60 * 1000;
  const timeSinceLastPoll = now - new Date(lastPollTimestamp).getTime();
  const result = timeSinceLastPoll >= intervalMs;

  if (result) {
      logger.debug(`[PollCheck][${pollType}] ID=${device.id}: Интервал ${intervalMinutes} мин пройден (${Math.round(timeSinceLastPoll/60000)} мин). Нужно опросить.`);
  } else {
      logger.debug(`[PollCheck][${pollType}] ID=${device.id}: Интервал ${intervalMinutes} мин НЕ пройден (${Math.round(timeSinceLastPoll/60000)} мин). Пропуск.`);
  }
  return result;
}


// Функция для запуска планировщика
const startScheduler = async () => {

  // --- Новая задача: Очистка старых данных (раз в день в 4:00 ночи) ---
  cron.schedule('0 4 * * *', async () => {
    logger.info('[Scheduler] Запуск плановой очистки старых данных...');
    try {
      await retentionManager.cleanupOldData();
      logger.info('[Scheduler] Плановая очистка старых данных завершена.');
    } catch (error) {
      logger.error(`[Scheduler] Ошибка во время плановой очистки старых данных: ${error.message}`);
      // Уведомление об ошибке уже отправляется внутри cleanupOldData
    }
  });
  
  // --- Новая задача: Проверка возраста API ключей (раз в день в 3:00 ночи) ---
  cron.schedule('0 3 * * *', async () => {
    logger.info('[Scheduler] Запуск плановой проверки возраста API-ключей...');
    try {
      const expirationDate = new Date();
      expirationDate.setDate(expirationDate.getDate() - API_KEY_EXPIRATION_DAYS);

      const oldKeys = await ApiKey.findAll({
        where: {
          // Ищем ключи, созданные ИЛИ обновленные более X дней назад
          // Используем updatedAt, т.к. оно обновляется и при создании
          updatedAt: {
            [Op.lt]: expirationDate
          },
          is_enabled: true // Проверяем только активные ключи
        },
        attributes: ['key', 'description', 'role', 'updatedAt'], // Запрашиваем нужные поля
      });

      if (oldKeys.length > 0) {
        logger.warn(`[Scheduler] Найдено ${oldKeys.length} активных API-ключей, которые не обновлялись более ${API_KEY_EXPIRATION_DAYS} дней.`);
        for (const key of oldKeys) {
          const maskedKey = key.key.substring(0, 4) + '...'; // Маскируем ключ для сообщения
          await createNotification(
            'security',
            'warning',
            `API-ключ "${key.description || maskedKey}" (Роль: ${key.role}) не обновлялся с ${key.updatedAt.toISOString().slice(0, 10)}. Рекомендуется сменить ключ.`,
            { id: key.key, type: 'key' } // Связываем с ключом
          );
        }
      } else {
        logger.info('[Scheduler] Активных устаревших API-ключей не найдено.');
      }
    } catch (error) {
      logger.error(`[Scheduler] Ошибка при проверке возраста API-ключей: ${error.message}`);
      // Создаем общее уведомление об ошибке проверки
      await createNotification('system', 'error', `Ошибка при проверке возраста API-ключей: ${error.message}`);
    }
  });

  // Планировщик для интервалов (датчики и камеры)
  cron.schedule('* * * * *', async () => {
    // Этот блок выполняется каждую минуту
    const schedules = await Schedule.findAll({ where: { schedule_type: 'interval' } });

    for (const schedule of schedules) {
      const device = await Device.findByPk(schedule.device_id);
      if (device && device.is_active) {
        // Проверяем, прошло ли нужное количество времени с последнего опроса
        // Для простоты предположим, что интервал задается в минутах и опрашиваем каждую минуту
        // Здесь можно добавить логику проверки интервала

        // Отправляем команду устройству
        const command_type = commandsConfig[device.type].commands[0]; // Например, 'getData' для сенсора
        await sendCommand({
          device_id: device.id,
          command_type,
          parameters: {},
        });
      }
    }
  });
  
  // Планировщик для временных диапазонов (лампы, вентиляция, полив)
  cron.schedule('* * * * *', async () => {
  // Планировщик для временных диапазонов
  const schedules = await Schedule.findAll({ where: { schedule_type: 'range' } });
  const currentTime = new Date();
  const currentTotalMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();

  for (const schedule of schedules) {
    const device = await Device.findByPk(schedule.device_id);
    if (device && device.is_active) {
      for (const timeRangeObj of schedule.time_ranges) {
        const { range, power } = timeRangeObj;
        const [start, end] = range.split('-');
        const [startHour, startMinute] = start.split(':').map(Number);
        const [endHour, endMinute] = end.split(':').map(Number);

        let startTotalMinutes = startHour * 60 + startMinute;
        let endTotalMinutes = endHour * 60 + endMinute;

        if (endTotalMinutes <= startTotalMinutes) {
          endTotalMinutes += 24 * 60;
        }

        let adjustedCurrentTotalMinutes = currentTotalMinutes;
        if (adjustedCurrentTotalMinutes < startTotalMinutes) {
          adjustedCurrentTotalMinutes += 24 * 60;
        }

        if (adjustedCurrentTotalMinutes >= startTotalMinutes && adjustedCurrentTotalMinutes < endTotalMinutes) {
          // Отправляем команду 'turnOn' с указанной мощностью
          await sendCommand({
            device_id: device.id,
            command_type: 'turnOn',
            parameters: { power },
          });
        } else {
          // Отправляем команду 'turnOff'
          await sendCommand({
            device_id: device.id,
            command_type: 'turnOff',
            parameters: {},
          });
        }
      }
    }
   }
  });

  // Планировщик для периодического полива
  cron.schedule('* * * * *', async () => {
    const schedules = await Schedule.findAll({ where: { schedule_type: 'periodic' } });
    const currentTime = new Date();

    for (const schedule of schedules) {
      const device = await Device.findByPk(schedule.device_id);
      if (device && device.is_active) {
        const lastIrrigation = await OperationHistory.findOne({
          where: {
            device_id: device.id,
            operation_type: 'irrigation',
          },
          order: [['timestamp', 'DESC']],
        });

        const nextIrrigationTime = lastIrrigation
          ? new Date(lastIrrigation.timestamp.getTime() + schedule.interval * 60000)
          : null;

        if (!nextIrrigationTime || currentTime >= nextIrrigationTime) {
          // Отправляем команду полива с указанным объёмом
          await sendCommand({
            device_id: device.id,
            command_type: 'waterVolume',
            parameters: { volume: schedule.volume },
          });
        }
      }
    }
  });

  // Планировщик для кастомных времён полива
  cron.schedule('* * * * *', async () => {
    const schedules = await Schedule.findAll({ where: { schedule_type: 'custom_times' } });
    const currentTime = new Date();
    const currentTimeStr = `${currentTime.getHours()}:${currentTime.getMinutes()}`;

    for (const schedule of schedules) {
      const device = await Device.findByPk(schedule.device_id);
      if (device && device.is_active) {
        for (const ct of schedule.custom_times) {
          if (ct.time === currentTimeStr) {
            await sendCommand({
              device_id: device.id,
              command_type: 'waterVolume',
              parameters: { volume: ct.volume },
            });
          }
        }
      }
    }
  });

    // --- НОВЫЙ ПЛАНИРОВЩИК ОПРОСА ДАННЫХ (ДЛЯ СЕНСОРОВ) ---
  // Проверяем каждые 10 секунд
  cron.schedule('*/10 * * * * *', async () => {
    logger.debug('[Scheduler][DataPoll] Запуск проверки опроса данных сенсоров...');
    try {
      const sensorDevices = await Device.findAll({ where: { is_active: true, type: 'sensor' } });
      if (sensorDevices.length === 0) return;

      for (const device of sensorDevices) {
        if (await shouldPoll(device, 'data')) {
           logger.info(`[Scheduler][DataPoll] Отправка getData для сенсора ID=${device.id}`);
           sendCommand({ device_id: device.id, command_type: 'getData', parameters: {} })
             .catch(err => logger.error(`[Scheduler][DataPoll] Ошибка отправки getData для ${device.id}: ${err.message}`));
           await new Promise(resolve => setTimeout(resolve, 100)); // Пауза
        }
      }
    } catch (error) {
       logger.error(`[Scheduler][DataPoll] Ошибка: ${error.message}`);
       await createNotification('system', 'error', `Ошибка при опросе данных сенсоров: ${error.message}`);
    }
    logger.debug('[Scheduler][DataPoll] Проверка опроса данных сенсоров завершена.');
  });

  // --- НОВЫЙ ПЛАНИРОВЩИК ОПРОСА СТАТУСОВ (ДЛЯ ВСЕХ УСТРОЙСТВ) ---
  // Проверяем каждые 15 секунд
  cron.schedule('*/15 * * * * *', async () => {
    logger.debug('[Scheduler][StatusPoll] Запуск проверки опроса статусов...');
    try {
      const allActiveDevices = await Device.findAll({ where: { is_active: true } });
      if (allActiveDevices.length === 0) return;

      for (const device of allActiveDevices) {
        if (await shouldPoll(device, 'status')) {
           logger.info(`[Scheduler][StatusPoll] Отправка getStatus для ID=${device.id}, Type=${device.type}`);
           sendCommand({ device_id: device.id, command_type: 'getStatus', parameters: {} })
             .catch(err => logger.error(`[Scheduler][StatusPoll] Ошибка отправки getStatus для ${device.id}: ${err.message}`));
           await new Promise(resolve => setTimeout(resolve, 100)); // Пауза
        }
      }
    } catch (error) {
       logger.error(`[Scheduler][StatusPoll] Ошибка: ${error.message}`);
       await createNotification('system', 'error', `Ошибка при опросе статусов: ${error.message}`);
    }
     logger.debug('[Scheduler][StatusPoll] Проверка опроса статусов завершена.');
  });


  // Планировщик проверки свободного места на диске (каждый час)
  cron.schedule('0 * * * *', async () => {
    try {
      logger.info('Запуск плановой проверки свободного места на диске...');
      const diskSpace = await diskSpaceManager.getDiskSpace({ forceRefresh: true });
      const settings = diskSpaceManager.getStorageSettings();

      // Проверяем на ошибку получения данных о диске
      if (diskSpace.error) {
          logger.error(`Плановая проверка: ${diskSpace.error}`);
          await createNotification(
              'storage',
              'error',
              `Не удалось проверить свободное место на диске: ${diskSpace.error}`
          );
          return; // Выходим, если не можем проверить
      }

      logger.info(`Свободное место: ${diskSpace.freeSpace.toFixed(2)} МБ из ${diskSpace.totalSpace.toFixed(2)} МБ (${diskSpace.usedPercentage.toFixed(1)}% использовано)`);

      // --- Генерация уведомлений ---
      let notificationMessage = null;
      let notificationLevel = 'info';
      let notificationType = 'storage';

      if (diskSpace.freeSpace < settings.MIN_FREE_SPACE_MB) {
        notificationLevel = 'error'; // Критично - уровень error
        notificationMessage = `Критически мало свободного места: ${diskSpace.freeSpace.toFixed(2)} МБ (${diskSpace.usedPercentage.toFixed(1)}% занято). Автоочистка ${settings.AUTO_CLEANUP_ENABLED ? 'будет запущена' : 'отключена'}.`;
        logger.error(notificationMessage); // Логируем как ошибку

        // Запускаем очистку, если включена
        if (settings.AUTO_CLEANUP_ENABLED) {
          logger.info('Запуск автоматической очистки старых фотографий...');
          const result = await diskSpaceManager.cleanupOldPhotos();
          logger.info(`Автоочистка завершена. Удалено фотографий: ${result.photosDeleted}, освобождено: ${result.spaceFreed.toFixed(2)} МБ`);
          // Можно создать еще одно уведомление об успешной очистке (уровень info)
          await createNotification('storage', 'info', `Автоочистка завершена. Удалено ${result.photosDeleted} фото.`);
        }

      } else if (diskSpace.freeSpace < settings.WARNING_THRESHOLD_MB) {
        notificationLevel = 'warning'; // Предупреждение
        notificationMessage = `Мало свободного места: ${diskSpace.freeSpace.toFixed(2)} МБ (${diskSpace.usedPercentage.toFixed(1)}% занято).`;
        logger.warn(notificationMessage); // Логируем как предупреждение
      }

      // Создаем уведомление ТОЛЬКО если есть сообщение (т.е. есть warning или error)
      // Внутри cron задачи для проверки диска
      if (notificationMessage) {
          // Связанной сущности нет
          await createNotification(notificationType, notificationLevel, notificationMessage);
      }
      // --- Конец генерации уведомлений ---

    } catch (error) {
      logger.error(`Ошибка при плановой проверке свободного места: ${error.message}`);
      // Создаем уведомление об ошибке проверки
      await createNotification('storage', 'error', `Ошибка при плановой проверке свободного места: ${error.message}`);
    }
  });

  logger.info('Планировщик обновлён и запущен.');
};

module.exports = { startScheduler };
