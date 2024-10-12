// src/middlewares/authenticate.js

const ApiKey = require('../models/apiKey'); // Если используете модель ApiKey
const logger = require('../utils/logger'); // Добавим логгер для ошибок в логгере

// Если API-ключи хранятся в базе данных
const authenticate = async (req, res, next) => {
  const apiKey = req.header('x-api-key');

  if (!apiKey) {
    return res.status(401).json({ message: 'API-ключ не предоставлен.' });
  }

  try {
    // Проверка API-ключа в базе данных
    const key = await ApiKey.findByPk(apiKey);
    if (!key) {
      return res.status(401).json({ message: 'Недействительный API-ключ.' });
    }

    // Можно добавить дополнительную информацию в req, если необходимо
    req.apiKey = key;

    next();
  } catch (error) {
    logger.error(`Ошибка при аутентификации API-ключа: ${err.message}`);
    res.status(401).json({ message: 'Недействительный API-ключ.' });
  }
};

module.exports = {
  authenticate,
};
