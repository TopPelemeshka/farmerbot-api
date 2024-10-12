// src/scheduler.js

const cron = require('node-cron');
const Schedule = require('./models/schedule');
const Device = require('./models/device');
const { sendCommand } = require('./producers/sendCommand');
const logger = require('./utils/logger'); // Импортируем логгер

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

  logger.info('Планировщик обновлён и запущен.');
};

module.exports = { startScheduler };
