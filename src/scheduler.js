// src/scheduler.js

const cron = require('node-cron');
const Schedule = require('./models/schedule');
const Device = require('./models/device');
const { sendCommand } = require('./producers/sendCommand');
const OperationHistory = require('./models/operationHistory');
const logger = require('./utils/logger');
const commandsConfig = require('./config/commands');
const diskSpaceManager = require('./utils/diskSpaceManager');

// Функция для запуска планировщика
const startScheduler = async () => {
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
      
      const { freeSpace, totalSpace, usedPercentage } = await diskSpaceManager.getDiskSpace({ forceRefresh: true });
      const settings = diskSpaceManager.getStorageSettings();
      
      logger.info(`Свободное место: ${freeSpace.toFixed(2)} МБ из ${totalSpace.toFixed(2)} МБ (${usedPercentage.toFixed(1)}% использовано)`);
      
      // Проверяем уровень свободного места
      if (freeSpace < settings.MIN_FREE_SPACE_MB) {
        logger.warn(`Критически мало свободного места: ${freeSpace.toFixed(2)} МБ`);
        
        // Если включена автоочистка, выполняем её
        if (settings.AUTO_CLEANUP_ENABLED) {
          logger.info('Запуск автоматической очистки старых фотографий...');
          const result = await diskSpaceManager.cleanupOldPhotos();
          
          logger.info(`Автоочистка завершена. Удалено фотографий: ${result.photosDeleted}, освобождено: ${result.spaceFreed.toFixed(2)} МБ`);
        } else {
          logger.warn('Автоматическая очистка отключена. Рекомендуется освободить место вручную.');
        }
      } else if (freeSpace < settings.WARNING_THRESHOLD_MB) {
        logger.warn(`Мало свободного места: ${freeSpace.toFixed(2)} МБ`);
      }
    } catch (error) {
      logger.error(`Ошибка при проверке свободного места: ${error.message}`);
    }
  });

  logger.info('Планировщик обновлён и запущен.');
};

module.exports = { startScheduler };
