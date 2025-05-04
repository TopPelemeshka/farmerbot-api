// src/utils/jwtUtils.js
const jwt = require('jsonwebtoken');
const logger = require('./logger');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1d'; // По умолчанию 1 день

if (!JWT_SECRET) {
  logger.error('Критическая ошибка: JWT_SECRET не определен в .env!');
  process.exit(1);
}

/**
 * Генерирует JWT токен
 * @param {object} user - Объект пользователя (или только { id, username, role })
 * @returns {string} - Сгенерированный JWT токен
 */
const generateToken = (user) => {
  const payload = {
    userId: user.id,
    username: user.username,
    role: user.role,
  };

  try {
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
    logger.debug(`[JWT] Сгенерирован токен для пользователя ${user.username}`);
    return token;
  } catch (error) {
    logger.error(`[JWT] Ошибка при генерации токена для ${user.username}: ${error.message}`);
    throw new Error('Ошибка генерации токена.');
  }
};

/**
 * Верифицирует JWT токен
 * @param {string} token - JWT токен
 * @returns {object | null} - Декодированные данные пользователя или null при ошибке
 */
const verifyToken = (token) => {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    logger.debug(`[JWT] Токен успешно верифицирован для пользователя ${decoded.username}`);
    return decoded;
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      logger.warn(`[JWT] Попытка использовать истекший токен.`);
    } else if (error instanceof jwt.JsonWebTokenError) {
      logger.warn(`[JWT] Невалидный токен: ${error.message}`);
    } else {
      logger.error(`[JWT] Ошибка при верификации токена: ${error.message}`);
    }
    return null;
  }
};

module.exports = {
  generateToken,
  verifyToken,
};