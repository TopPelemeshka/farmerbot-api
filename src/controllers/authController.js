// src/controllers/authController.js
const { User } = require('../models');
const { generateToken, verifyToken } = require('../utils/jwtUtils');
const logger = require('../utils/logger');

/**
 * Вход пользователя по логину и паролю
 */
const login = async (req, res, next) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ message: 'Необходимо указать имя пользователя и пароль.' });
  }

  try {
    const user = await User.findOne({ where: { username } });

    if (!user) {
      logger.warn(`[Auth] Попытка входа для несуществующего пользователя: ${username}`);
      return res.status(401).json({ message: 'Неверное имя пользователя или пароль.' });
    }

    if (!user.is_active) {
       logger.warn(`[Auth] Попытка входа для неактивного пользователя: ${username}`);
       return res.status(401).json({ message: 'Учетная запись пользователя неактивна.' });
    }

    const isPasswordValid = await user.validatePassword(password);

    if (!isPasswordValid) {
      logger.warn(`[Auth] Неверный пароль для пользователя: ${username}`);
      return res.status(401).json({ message: 'Неверное имя пользователя или пароль.' });
    }

    // Генерация JWT токена
    const token = generateToken(user);

    logger.info(`[Auth] Пользователь ${username} успешно вошел в систему.`);
    res.status(200).json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
      },
    });
  } catch (error) {
    logger.error(`[Auth] Ошибка при входе пользователя ${username}: ${error.message}`);
    next(error); // Передаем ошибку в централизованный обработчик
  }
};

/**
 * Валидация JWT токена
 */
const validateToken = (req, res, next) => {
    // Ожидаем, что токен был проверен middleware authenticateJwt
    if (!req.user) {
        // Это не должно происходить, если middleware настроен правильно
         logger.error('[Auth] Ошибка: Отсутствует req.user в validateToken, хотя middleware должен был его добавить.');
        return res.status(401).json({ message: 'Невалидный или отсутствующий токен.' });
    }
    logger.debug(`[Auth] Токен валиден для пользователя: ${req.user.username}`);
    // Возвращаем данные из токена, которые добавил middleware
    res.status(200).json(req.user);
};


module.exports = {
  login,
  validateToken,
};