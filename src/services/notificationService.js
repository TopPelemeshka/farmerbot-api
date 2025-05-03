// src/services/notificationService.js

const { Notification } = require('../models');
const logger = require('../utils/logger');
const { Op } = require('sequelize');

/**
 * Создает новое уведомление в базе данных, если нет аналогичного непрочитанного.
 * @param {'storage' | 'system' | 'security' | 'device_error' | 'scenario_error' | 'info'} type - Тип уведомления.
 * @param {'info' | 'warning' | 'error'} level - Уровень важности.
 * @param {string} message - Текст уведомления.
 * @param {{id: string, type: string} | null} relatedEntity - Информация о связанной сущности (опционально).
 */
const createNotification = async (type, level, message, relatedEntity = null) => {
  try {
    if (!type || !level || !message) {
      logger.warn('[NotificationService] Попытка создать уведомление с неполными данными.', { type, level, message });
      return;
    }

    // --- Третий вариант логики предотвращения спама ---
    // 1. Ищем ВСЕ непрочитанные уведомления с таким же типом и уровнем
    const potentialDuplicates = await Notification.findAll({
      where: {
        type,
        level,
        is_read: false, // Только непрочитанные
      }
    });

    // 2. Проверяем найденные уведомления в коде Node.js
    let foundDuplicate = null;
    if (potentialDuplicates.length > 0) {
      logger.debug(`[NotificationService] Найдено ${potentialDuplicates.length} потенциальных дубликатов для [${level}] ${type}. Проверка совпадений...`);
      for (const existing of potentialDuplicates) {
        const messagesMatch = existing.message === message;
        const entitiesMatch = (existing.related_entity_id === (relatedEntity?.id || null)) &&
                              (existing.related_entity_type === (relatedEntity?.type || null));

        if (messagesMatch && entitiesMatch) {
          foundDuplicate = existing;
          logger.debug(`[NotificationService] Найден точный дубликат ID: ${foundDuplicate.id}. Сообщение: ${message.substring(0,30)}..., Сущность: ${relatedEntity?.id || 'null'}`);
          break; // Нашли точный дубликат, выходим из цикла
        } else {
             logger.debug(`[NotificationService] ID: ${existing.id} не является точным дубликатом. Msg совпало: ${messagesMatch}, Entity совпало: ${entitiesMatch}`);
        }
      }
    }

    if (foundDuplicate) {
      // Обновляем время у существующего дубликата
      await foundDuplicate.update({ updatedAt: new Date() });
      logger.debug(`[NotificationService] Обновлено время для идентичного непрочитанного уведомления (ID: ${foundDuplicate.id}). Новое уведомление не создано.`);
      return; // Не создаем новое уведомление
    }
    // --- Конец третьего варианта логики ---

    // Если дубликат не найден, создаем новое уведомление
    const notificationData = {
      type,
      level,
      message,
      is_read: false,
      related_entity_id: relatedEntity?.id || null,
      related_entity_type: relatedEntity?.type || null,
    };

    const newNotification = await Notification.create(notificationData);
    logger.info(`[NotificationService] Создано уведомление ID: ${newNotification.id} [${level.toUpperCase()}] ${type} - ${message.substring(0, 50)}...`);

  } catch (error) {
    logger.error(`[NotificationService] Ошибка при создании уведомления: ${error.message}`, { type, level, message });
  }
};

module.exports = {
  createNotification,
};