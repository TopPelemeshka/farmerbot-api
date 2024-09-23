// src/middlewares/authenticate.js

const ApiKey = require('../models/apiKey'); // Если используете модель ApiKey
require('dotenv').config();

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
      return res.status(403).json({ message: 'Недействительный API-ключ.' });
    }

    // Можно добавить дополнительную информацию в req, если необходимо
    req.apiKey = key;

    next();
  } catch (error) {
    console.error('Ошибка при аутентификации API-ключа:', error);
    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
};

// Если API-ключи хранятся в переменных окружения
const authenticateFromEnv = (req, res, next) => {
  const apiKey = req.header('x-api-key');

  if (!apiKey) {
    return res.status(401).json({ message: 'API-ключ не предоставлен.' });
  }

  const validKeys = process.env.API_KEYS.split(',');

  if (!validKeys.includes(apiKey)) {
    return res.status(403).json({ message: 'Недействительный API-ключ.' });
  }

  next();
};

module.exports = {
  authenticate,
  authenticateFromEnv,
};
