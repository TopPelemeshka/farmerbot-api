// src/middlewares/authenticate.js

const ApiKey = require('../models/apiKey');
const logger = require('../utils/logger');

const authenticate = async (req, res, next) => {
  const apiKey = req.header('x-api-key');

  if (!apiKey) {
    return res.status(401).json({ message: 'API-ключ не предоставлен.' });
  }

  try {
    const keyInstance = await ApiKey.findByPk(apiKey);
    if (!keyInstance) {
      return res.status(401).json({ message: 'Недействительный API-ключ.' });
    }

    // Добавляем ключ и его роль в запрос
    req.apiKey = {
      key: keyInstance.key,
      role: keyInstance.role,
    };

    next();
  } catch (error) {
    logger.error(`Ошибка при аутентификации API-ключа: ${error.message}`);
    res.status(401).json({ message: 'Недействительный API-ключ.' });
  }
};

module.exports = {
  authenticate,
};
