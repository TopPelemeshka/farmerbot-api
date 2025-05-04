// src/scheduler.js

const cron = require('node-cron');
const Schedule = require('./models/schedule');
const Device = require('./models/device');
const ApiKey = require('./models/apiKey');
const { sendCommand } = require('./producers/sendCommand');
const OperationHistory = require('./models/operationHistory');
const retentionManager = require('./utils/retentionManager');
const logger = require('./utils/logger');
const commandsConfig = require('./config/commands');
const diskSpaceManager = require('./utils/diskSpaceManager');
const { createNotification } = require('./services/notificationService');

const API_KEY_EXPIRATION_DAYS = 360; // Дней до "устаревания" ключа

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


  cron.schedule('*/5 * * * * *', async () => { // Каждые 5 секунд для сенсоров, вместо стандартной 1 минуты
    //logger.info('sensor_periodic cron task triggered.');
    try {
      const schedules = await Schedule.findAll({
        where: { schedule_type: 'sensor_periodic' },
      });

      //logger.info(`Найдено ${schedules.length} расписаний типа 'sensor_periodic'.`);

      const now = new Date();

      for (const schedule of schedules) {
        const device = await Device.findByPk(schedule.device_id);
        if (!device) {
          logger.warn(`Устройство с ID=${schedule.device_id} не найдено.`);
          continue;
        }
        if (!device.is_active) {
          logger.warn(`Устройство с ID=${device.id} не активно.`);
          continue;
        }
        if (device.type !== 'sensor') {
          logger.warn(`Устройство с ID=${device.id} не является сенсором.`);
          continue;
        }

        const intervalInSeconds = schedule.interval;
        if (!intervalInSeconds || intervalInSeconds <= 0) {
          logger.warn(`Некорректный интервал для расписания ID=${schedule.id}.`);
          continue;
        }

        // Получение последней успешной операции сбора данных
        const lastSensorOperation = await OperationHistory.findOne({
          where: {
            device_id: device.id,
            operation_type: 'sensor',
            success: true,
          },
          order: [['timestamp', 'DESC']],
        });

        let lastTime = lastSensorOperation ? lastSensorOperation.timestamp : null;

        if (!lastTime) {
          logger.info(`Отправка команды 'getData' для устройства ID=${device.id}, т.к. нет предыдущих операций.`);
          await sendCommand({
            device_id: device.id,
            command_type: 'getData',
            parameters: {},
          });
          logger.info(`Команда 'getData' отправлена для устройства ID=${device.id}`);
        } else {
          const diffMs = now.getTime() - lastTime.getTime();
          const diffSec = diffMs / 1000;
          logger.info(`Интервал для устройства ID=${device.id}: прошло ${diffSec.toFixed(2)} секунд.`);
          if (diffSec >= intervalInSeconds) {
            logger.info(`Отправка команды 'getData' для устройства ID=${device.id}, интервал прошёл.`);
            await sendCommand({
              device_id: device.id,
              command_type: 'getData',
              parameters: {},
            });
            logger.info(`Команда 'getData' отправлена для устройства ID=${device.id}`);
          } else {
            logger.info(`Интервал для устройства ID=${device.id} ещё не прошёл (${diffSec.toFixed(2)} < ${intervalInSeconds}).`);
          }
        }
      }
    } catch (error) {
      logger.error(`Ошибка в sensor_periodic cron task: ${error.message}`);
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
