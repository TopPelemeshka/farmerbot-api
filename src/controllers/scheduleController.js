// src/controllers/scheduleController.js

const Schedule = require('../models/schedule');
const Device = require('../models/device');
const logger = require('../utils/logger'); // Импортируем логгер

/**
 * Создание нового расписания
 */
const createSchedule = async (req, res) => {
  try {
    const { id } = req.params; // ID устройства
    const {
      schedule_type,
      interval,
      time_ranges,
      custom_times,
      volume,
    } = req.body;

    // Проверка существования устройства
    const device = await Device.findByPk(id);
    if (!device) {
      logger.warn(`Попытка создать расписание для несуществующего устройства: ID=${id}`);
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    // Если это сенсор, разрешаем только sensor_periodic
    if (device.type === 'sensor') {
      if (schedule_type !== 'sensor_periodic') {
        logger.warn(`Неверный тип расписания для сенсора ID=${id}: ${schedule_type}`);
        return res.status(400).json({
          message: 'Для сенсора допускается только тип расписания "sensor_periodic".'
        });
      }

      // Проверяем наличие interval (в секундах)
      if (!interval || typeof interval !== 'number' || interval <= 0) {
        logger.warn(`Недостаточно данных для создания sensor_periodic расписания для сенсора ID=${id}`);
        return res.status(400).json({
          message: 'Для "sensor_periodic" необходимо указать положительный "interval" (в секундах).'
        });
      }

      // volume здесь не нужен, поэтому не проверяем.

    } else {
      // Для НЕ-сенсоров логика остаётся прежней
      if (schedule_type === 'periodic') {
        // Старое поведение: нужен interval (в минутах) и volume
        if (!interval || !volume) {
          logger.warn(`Недостаточно данных для создания периодического расписания для устройства ID=${id}`);
          return res.status(400).json({
            message: 'Для "periodic" необходимо указать "interval" (в минутах) и "volume".'
          });
        }
      } else if (schedule_type === 'custom_times') {
        if (!Array.isArray(custom_times) || custom_times.length === 0) {
          logger.warn(`Недостаточно данных для создания расписания с кастомными временами для устройства ID=${id}`);
          return res.status(400).json({
            message: 'Поле "custom_times" должно быть непустым массивом.'
          });
        }
        for (const ct of custom_times) {
          if (!ct.time || ct.volume === undefined) {
            logger.warn(`Некорректные данные в "custom_times" для устройства ID=${id}`);
            return res.status(400).json({
              message: 'Каждый элемент "custom_times" должен содержать "time" и "volume".'
            });
          }
        }
      }
      // Для "interval" или "range" и т.д. — как было раньше,
      // если есть какая-то дополнительная проверка, оставьте её.
    }

    // Создаём запись расписания в базе данных
    const schedule = await Schedule.create({
      device_id: id,
      schedule_type,
      interval,
      time_ranges,
      custom_times,
      volume,
    });

    logger.info(`Создано новое расписание: ID=${schedule.id} для устройства ID=${id}`);
    res.status(201).json({ message: 'Расписание создано.', schedule });
  } catch (error) {
    logger.error(`Ошибка при создании расписания для устройства ID=${req.params.id}: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Получение расписаний устройства
 */
const getDeviceSchedules = async (req, res) => {
  try {
    const { id } = req.params; // ID устройства

    // Проверка существования устройства
    const device = await Device.findByPk(id);
    if (!device) {
      logger.warn(`Попытка получить расписания для несуществующего устройства: ID=${id}`);
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    // Получение всех расписаний устройства
    const schedules = await Schedule.findAll({ where: { device_id: id } });

    logger.info(`Получено ${schedules.length} расписаний для устройства ID=${id}`);
    res.status(200).json(schedules);
  } catch (error) {
    logger.error(`Ошибка при получении расписаний для устройства ID=${req.params.id}: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Удаление расписания по ID
 */
const deleteSchedule = async (req, res) => {
  try {
    const { id, scheduleId } = req.params;

    // Поиск расписания по ID
    const schedule = await Schedule.findByPk(scheduleId);
    if (!schedule) {
      logger.warn(`Попытка удалить несуществующее расписание: ID=${scheduleId}`);
      return res.status(404).json({ message: 'Расписание не найдено.' });
    }

    // Проверка принадлежности расписания устройству
    if (schedule.device_id !== id) {
      logger.warn(`Расписание ID=${scheduleId} не принадлежит устройству ID=${id}`);
      return res.status(403).json({ message: 'Недостаточно прав для удаления этого расписания.' });
    }

    // Удаление расписания
    await schedule.destroy();

    logger.info(`Расписание удалено: ID=${scheduleId}`);
    res.status(200).json({ message: 'Расписание удалено.' });
  } catch (error) {
    logger.error(`Ошибка при удалении расписания ID=${req.params.scheduleId}: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

module.exports = {
  createSchedule,
  getDeviceSchedules,
  deleteSchedule,
};
