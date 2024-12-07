// src/controllers/statisticsController.js
const { Device, SensorData } = require('../models');
const { Op, fn, col, literal } = require('sequelize');

const getStatistics = async (req, res) => {
  try {
    const { type, group_by, start_date, end_date } = req.query;

    // Проверка входных данных
    if (!type || !group_by || !start_date || !end_date) {
      return res.status(400).json({ message: 'Необходимо указать type, group_by, start_date, end_date.' });
    }

    const allowedTypes = ['temperature', 'humidity', 'co2', 'light_intensity', 'soil_moisture', 'soil_ph', 'pressure', 'oxygen', 'uv_index'];
    if (!allowedTypes.includes(type)) {
      return res.status(400).json({ message: `Неверный тип данных. Разрешённые значения: ${allowedTypes.join(', ')}.` });
    }

    const allowedGroups = ['minute', 'hour', 'day'];
    if (!allowedGroups.includes(group_by)) {
      return res.status(400).json({ message: `Неверный интервал группировки. Разрешённые значения: ${allowedGroups.join(', ')}.` });
    }

    const truncInterval = group_by; // 'minute', 'hour' или 'day'

    // Получаем все активные сенсоры
    const sensorDevices = await Device.findAll({
      where: { type: 'sensor', is_active: true },
      attributes: ['id', 'name', 'location']
    });

    const results = [];

    for (const device of sensorDevices) {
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

    if (results.length === 0) {
      return res.status(404).json({ message: 'Нет данных по указанным параметрам.' });
    }

    res.json(results);
  } catch (error) {
    console.error(`Ошибка при получении статистики: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

module.exports = { getStatistics };
