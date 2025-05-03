// src/controllers/notificationController.js

const { Notification } = require('../models');
const { Op } = require('sequelize');
const logger = require('../utils/logger');

/**
 * Получение списка уведомлений с фильтрацией и пагинацией.
 */
const getNotifications = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      is_read, // 'true', 'false' или не указан
      level,   // 'info', 'warning', 'error'
      type,    // 'storage', 'system', ...
    } = req.query;

    const offset = (parseInt(page) - 1) * parseInt(limit);
    const where = {};

    // Фильтрация
    if (is_read !== undefined) {
      where.is_read = (String(is_read).toLowerCase() === 'true');
    }
    if (level && ['info', 'warning', 'error'].includes(level)) {
      where.level = level;
    }
    if (type && ['storage', 'system', 'security', 'device_error', 'scenario_error', 'info'].includes(type)) {
      where.type = type;
    }

    const { count, rows } = await Notification.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset,
      order: [['createdAt', 'DESC']], // Сначала самые новые
    });

    logger.info(`Получен список уведомлений: ${rows.length} из ${count}`);
    res.status(200).json({
      total: count,
      page: parseInt(page),
      limit: parseInt(limit),
      total_pages: Math.ceil(count / parseInt(limit)),
      notifications: rows,
    });
  } catch (error) {
    logger.error(`Ошибка при получении списка уведомлений: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Пометка уведомления как прочитанного.
 */
const markAsRead = async (req, res) => {
  try {
    const { notificationId } = req.params;
    const notification = await Notification.findByPk(notificationId);

    if (!notification) {
      logger.warn(`Попытка пометить как прочитанное несуществующее уведомление: ID=${notificationId}`);
      return res.status(404).json({ message: 'Уведомление не найдено.' });
    }

    if (notification.is_read) {
      return res.status(200).json({ message: 'Уведомление уже прочитано.', notification });
    }

    await notification.update({ is_read: true });
    logger.info(`Уведомление помечено как прочитанное: ID=${notificationId}`);
    res.status(200).json({ message: 'Уведомление помечено как прочитанное.', notification });
  } catch (error) {
    logger.error(`Ошибка при пометке уведомления как прочитанного ID=${req.params.notificationId}: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Пометка всех непрочитанных уведомлений как прочитанных.
 */
const markAllAsRead = async (req, res) => {
  try {
    const [affectedCount] = await Notification.update(
      { is_read: true },
      { where: { is_read: false } }
    );

    logger.info(`Помечено как прочитанные ${affectedCount} уведомлений.`);
    res.status(200).json({ message: `Помечено как прочитанные ${affectedCount} уведомлений.` });
  } catch (error) {
    logger.error(`Ошибка при пометке всех уведомлений как прочитанных: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Удаление уведомления по ID.
 */
const deleteNotification = async (req, res) => {
    try {
      const { notificationId } = req.params;
      const notification = await Notification.findByPk(notificationId);

      if (!notification) {
        logger.warn(`Попытка удалить несуществующее уведомление: ID=${notificationId}`);
        return res.status(404).json({ message: 'Уведомление не найдено.' });
      }

      await notification.destroy();
      logger.info(`Уведомление удалено: ID=${notificationId}`);
      res.status(200).json({ message: 'Уведомление успешно удалено.' });
    } catch (error) {
      logger.error(`Ошибка при удалении уведомления ID=${req.params.notificationId}: ${error.message}`, error.stack);
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
};

/**
 * Удаление всех прочитанных уведомлений.
 */
const deleteReadNotifications = async (req, res) => {
  logger.info('[DeleteReadNotifs] Вызов контроллера deleteReadNotifications.');
  try {
    logger.info('[DeleteReadNotifs] Попытка выполнить Notification.destroy...');
    const affectedCount = await Notification.destroy({
      where: { is_read: true }
    });
    logger.info(`[DeleteReadNotifs] Notification.destroy завершен. Удалено: ${affectedCount}. Отправка ответа 200...`);
    res.status(200).json({ message: `Удалено ${affectedCount} прочитанных уведомлений.` });
  } catch (error) {
    logger.error(`[DeleteReadNotifs] Ошибка в catch блоке: ${error.name} - ${error.message}`, {
       stack: error.stack,
       originalError: error.original?.message
    });
    res.status(500).json({ message: 'Внутренняя ошибка сервера при удалении прочитанных уведомлений.' });
  }
};



module.exports = {
  getNotifications,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  deleteReadNotifications,
};