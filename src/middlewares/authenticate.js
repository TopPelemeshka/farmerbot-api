// src/middlewares/authenticate.js

const ApiKey = require('../models/apiKey');
const logger = require('../utils/logger');

const authenticate = async (req, res, next) => {
  const apiKey = req.header('x-api-key');

  if (!apiKey) {
    // Логируем попытку доступа без ключа
    logger.warn(`Доступ без API-ключа с IP: ${req.ip}. URL: ${req.originalUrl}`);
    return res.status(401).json({ message: 'API-ключ не предоставлен.' });
  }

  try {
    const keyInstance = await ApiKey.findByPk(apiKey);
    if (!keyInstance) {
       // Логируем попытку доступа с недействительным ключом
       logger.warn(`Недействительный API-ключ: ${apiKey.substring(0, 4)}... с IP: ${req.ip}. URL: ${req.originalUrl}`);
      return res.status(401).json({ message: 'Недействительный API-ключ.' });
    }

    // Проверка, включен ли ключ
    if (!keyInstance.is_enabled) {
       logger.warn(`Попытка доступа с отключенным API-ключом: ${apiKey.substring(0, 4)}... (Роль: ${keyInstance.role}) с IP: ${req.ip}. URL: ${req.originalUrl}`);
       return res.status(403).json({ message: 'API-ключ отключен.' }); // Используем 403 Forbidden
    }

    // Добавляем ключ и его роль в запрос для использования в следующих middleware (authorize)
    req.apiKey = {
      key: keyInstance.key,
      role: keyInstance.role,
      // Можно добавить is_enabled, если нужно в authorize, но authenticate уже проверил
    };

    // Логируем успешную аутентификацию (можно на уровне debug)
    logger.debug(`Успешная аутентификация: Ключ ${req.apiKey.key.substring(0, 4)}... (Роль: ${req.apiKey.role}) с IP: ${req.ip}. URL: ${req.originalUrl}`);

    next(); // Передаем управление следующему middleware
  } catch (error) {
    logger.error(`Ошибка при аутентификации API-ключа: ${error.message}`);
    res.status(500).json({ message: 'Ошибка сервера при аутентификации.' }); // Возвращаем 500 при ошибке БД
  }
};

module.exports = {
  authenticate,
};