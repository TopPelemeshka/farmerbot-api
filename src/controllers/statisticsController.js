// src/controllers/statisticsController.js
const { Device, SensorData } = require('../models');
const { Op, fn, col, literal } = require('sequelize');
const logger = require('../utils/logger'); // Импортируем логгер

/**
 * Получение статистики по сенсорам
 */
const getStatistics = async (req, res) => {
  const { type, group_by, start_date, end_date } = req.query;

  logger.info(`Получен запрос статистики: type=${type}, group_by=${group_by}, start_date=${start_date}, end_date=${end_date}`);

  try {
    // Проверка входных данных
    if (!type || !group_by || !start_date || !end_date) {
      logger.warn('Не указаны необходимые параметры: type, group_by, start_date, end_date.');
      return res.status(400).json({ message: 'Необходимо указать type, group_by, start_date, end_date.' });
    }

    const allowedTypes = ['temperature', 'humidity', 'co2', 'light_intensity', 'soil_moisture', 'soil_ph', 'pressure', 'oxygen', 'uv_index'];
    if (!allowedTypes.includes(type)) {
      logger.warn(`Неверный тип данных: "${type}". Разрешённые значения: ${allowedTypes.join(', ')}.`);
      return res.status(400).json({ message: `Неверный тип данных. Разрешённые значения: ${allowedTypes.join(', ')}.` });
    }

    const allowedGroups = ['minute', 'hour', 'day'];
    if (!allowedGroups.includes(group_by)) {
      logger.warn(`Неверный интервал группировки: "${group_by}". Разрешённые значения: ${allowedGroups.join(', ')}.`);
      return res.status(400).json({ message: `Неверный интервал группировки. Разрешённые значения: ${allowedGroups.join(', ')}.` });
    }

    const truncInterval = group_by; // 'minute', 'hour' или 'day'

    // Получаем все активные сенсоры
    const sensorDevices = await Device.findAll({
      where: { type: 'sensor', is_active: true },
      attributes: ['id', 'name', 'location']
    });

    logger.info(`Найдено ${sensorDevices.length} активных сенсоров.`);

    const results = [];

    for (const device of sensorDevices) {
      logger.info(`Получение данных для сенсора ID=${device.id}, Name=${device.name}`);

      const data = await SensorData.findAll({
        attributes: [
          [fn('date_trunc', truncInterval, col('timestamp')), 'time_interval'],
          [fn('AVG', col(type)), 'avg_value']
        ],
        where: {
          device_id: device.id,
          timestamp: {
            [Op.between]: [new Date(start_date), new Date(end_date)]
          },
          [type]: { [Op.ne]: null }
        },
        group: [literal(`date_trunc('${truncInterval}', "SensorData"."timestamp")`)],
        order: [literal(`date_trunc('${truncInterval}', "SensorData"."timestamp") ASC`)]
      });

      logger.info(`Для сенсора ID=${device.id} получено ${data.length} записей данных.`);

      const mappedData = data.map(d => ({
        timestamp: d.getDataValue('time_interval'),
        value: parseFloat(d.getDataValue('avg_value'))
      }));

      results.push({
        device_id: device.id,
        name: device.name,
        location: device.location,
        data: mappedData
      });
    }

    // Фильтруем устройства без данных
    const devicesWithData = results.filter(device => device.data.length > 0);

    if (devicesWithData.length === 0) {
      logger.warn('Нет данных по указанным параметрам.');
      return res.json({ message: 'Нет данных по указанным параметрам.', data: [] });
    }

    logger.info(`Статистика успешно получена. Количество устройств с данными: ${devicesWithData.length}`);
    res.json(devicesWithData);
  } catch (error) {
    logger.error(`Ошибка при получении статистики: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

module.exports = { getStatistics };
