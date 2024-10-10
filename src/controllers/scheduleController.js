// src/controllers/scheduleController.js

const Schedule = require('../models/schedule');
const Device = require('../models/device');

// Создание расписания
const createSchedule = async (req, res) => {
  try {
    const { id } = req.params;
    const { schedule_type, interval, time_ranges, custom_times, volume } = req.body;

    // Валидация данных в зависимости от типа расписания
    if (schedule_type === 'periodic') {
      if (!interval || !volume) {
        return res.status(400).json({ message: 'Для периодического расписания необходимо указать "interval" и "volume".' });
      }
    } else if (schedule_type === 'custom_times') {
      if (!Array.isArray(custom_times) || custom_times.length === 0) {
        return res.status(400).json({ message: 'Поле "custom_times" должно быть непустым массивом.' });
      }
      for (const ct of custom_times) {
        if (!ct.time || ct.volume === undefined) {
          return res.status(400).json({ message: 'Каждый элемент "custom_times" должен содержать "time" и "volume".' });
        }
      }
    }

    const schedule = await Schedule.create({
      device_id: id,
      schedule_type,
      interval,
      time_ranges,
    });

    res.status(201).json({ message: 'Расписание создано.', schedule });
  } catch (error) {
    console.error('Ошибка при создании расписания:', error);
    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
};

// Получение расписаний устройства
const getDeviceSchedules = async (req, res) => {
  try {
    const { id } = req.params;
    const schedules = await Schedule.findAll({ where: { device_id: id } });
    res.status(200).json(schedules);
  } catch (error) {
    console.error('Ошибка при получении расписаний:', error);
    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
};

// Удаление расписания
const deleteSchedule = async (req, res) => {
  try {
    const { scheduleId } = req.params;
    await Schedule.destroy({ where: { id: scheduleId } });
    res.status(200).json({ message: 'Расписание удалено.' });
  } catch (error) {
    console.error('Ошибка при удалении расписания:', error);
    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
};

module.exports = {
  createSchedule,
  getDeviceSchedules,
  deleteSchedule,
};
