// src/middlewares/authenticateJwt.js
const { verifyToken } = require('../utils/jwtUtils');
const logger = require('../utils/logger');

const authenticateJwt = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    logger.warn(`[JWT Auth] Отсутствует или неверный формат заголовка Authorization.`);
    return res.status(401).json({ message: 'Отсутствует или неверный формат токена авторизации.' });
  }

  const token = authHeader.split(' ')[1];
  const decoded = verifyToken(token);

  if (!decoded) {
    logger.warn(`[JWT Auth] Невалидный или истекший токен получен.`);
    return res.status(401).json({ message: 'Невалидный или истекший токен.' });
  }

  // Добавляем декодированные данные пользователя в объект запроса
  req.user = decoded; // содержит userId, username, role
  logger.debug(`[JWT Auth] Пользователь ${req.user.username} аутентифицирован через JWT.`);
  next();
};

module.exports = authenticateJwt;