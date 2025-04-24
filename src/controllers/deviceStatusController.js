// src/controllers/deviceStatusController.js

const { OperationHistory, Device } = require('../models');
const { Op } = require('sequelize');
const logger = require('../utils/logger');

/**
 * Получение последнего статуса устройства
 */
const getDeviceStatus = async (req, res) => {
  try {
    const { id } = req.params;

    // Проверяем существование устройства
    const device = await Device.findByPk(id);
    if (!device) {
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    // Ищем последнюю запись операции с данными статуса для устройства
    const lastStatusOperation = await OperationHistory.findOne({
      where: {
        device_id: id,
        status_data: { [Op.ne]: null }
      },
      order: [['timestamp', 'DESC']]
    });

    if (!lastStatusOperation) {
      return res.status(404).json({ 
        message: 'Статус устройства не найден. Сначала выполните команду getStatus.',
        device: {
          id: device.id,
          name: device.name,
          type: device.type,
          is_active: device.is_active
        }
      });
    }

    // Возвращаем данные о статусе
    res.status(200).json({
      device_id: id,
      device_name: device.name,
      device_type: device.type,
      timestamp: lastStatusOperation.timestamp,
      status: lastStatusOperation.status_data || {},
      operation_type: lastStatusOperation.operation_type
    });
  } catch (error) {
    logger.error(`Ошибка при получении статуса устройства ID=${req.params.id}: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Получение истории операций устройства
 */
const getDeviceOperationHistory = async (req, res) => {
  try {
    const { id } = req.params;
    const { limit = 10, offset = 0, operation_type, with_status = false } = req.query;

    // Проверяем существование устройства
    const device = await Device.findByPk(id);
    if (!device) {
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }

    // Формируем условие запроса
    const where = { device_id: id };
    
    // Если указан тип операции, добавляем его в условие
    if (operation_type) {
      where.operation_type = operation_type;
    }

    // Если запрошены только операции с данными статуса
    if (with_status === 'true' || with_status === '1') {
      where.status_data = { [Op.ne]: null };
    }

    // Получаем историю операций с пагинацией
    const operationHistory = await OperationHistory.findAndCountAll({
      where,
      order: [['timestamp', 'DESC']],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    res.status(200).json({
      device: {
        id: device.id,
        name: device.name,
        type: device.type
      },
      total: operationHistory.count,
      offset: parseInt(offset),
      limit: parseInt(limit),
      operations: operationHistory.rows
    });
  } catch (error) {
    logger.error(`Ошибка при получении истории операций устройства ID=${req.params.id}: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

module.exports = {
  getDeviceStatus,
  getDeviceOperationHistory
};