// src/controllers/userController.js
const { User } = require('../models');
const logger = require('../utils/logger');
const { Op } = require('sequelize');

// Получение списка всех пользователей
const getAllUsers = async (req, res, next) => {
  try {
    const users = await User.findAll({
      attributes: { exclude: ['passwordHash'] }, // Исключаем хеш пароля
      order: [['username', 'ASC']],
    });
    logger.info(`[User Mgmt] Получен список пользователей: ${users.length} записей.`);
    res.status(200).json(users);
  } catch (error) {
    logger.error(`[User Mgmt] Ошибка при получении списка пользователей: ${error.message}`);
    next(error);
  }
};

// Создание нового пользователя
const createUser = async (req, res, next) => {
  const { username, password, role, is_active } = req.body;
  try {
    // Модель сама захеширует пароль через хук beforeCreate
    const newUser = await User.create({
      username,
      passwordHash: password, // Передаем пароль для хеширования в хуке
      role: role || 'read_only', // Роль по умолчанию
      is_active: is_active !== undefined ? is_active : true // Статус по умолчанию
    });

    // Исключаем хеш пароля из ответа
    const { passwordHash, ...userWithoutPassword } = newUser.toJSON();
    logger.info(`[User Mgmt] Создан новый пользователь: ${username} (ID: ${newUser.id})`);
    res.status(201).json(userWithoutPassword);
  } catch (error) {
     if (error.name === 'SequelizeUniqueConstraintError') {
          logger.warn(`[User Mgmt] Попытка создать пользователя с существующим именем: ${username}`);
          return res.status(409).json({ message: 'Пользователь с таким именем уже существует.' });
     }
    logger.error(`[User Mgmt] Ошибка при создании пользователя ${username}: ${error.message}`);
    next(error);
  }
};

// Получение пользователя по ID
const getUserById = async (req, res, next) => {
  const { id } = req.params;
  try {
    const user = await User.findByPk(id, {
      attributes: { exclude: ['passwordHash'] },
    });
    if (!user) {
      logger.warn(`[User Mgmt] Пользователь с ID ${id} не найден.`);
      return res.status(404).json({ message: 'Пользователь не найден.' });
    }
    logger.info(`[User Mgmt] Получена информация о пользователе ID: ${id}`);
    res.status(200).json(user);
  } catch (error) {
    logger.error(`[User Mgmt] Ошибка при получении пользователя ID ${id}: ${error.message}`);
    next(error);
  }
};

// Обновление пользователя (роль, статус)
const updateUser = async (req, res, next) => {
  const { id } = req.params;
  const { role, is_active } = req.body;
  const updates = {};

  if (role !== undefined) updates.role = role;
  if (is_active !== undefined) updates.is_active = is_active;

  if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: 'Не указаны поля для обновления (role или is_active).' });
  }

  try {
    const user = await User.findByPk(id);
    if (!user) {
       logger.warn(`[User Mgmt] Попытка обновить несуществующего пользователя: ID=${id}`);
      return res.status(404).json({ message: 'Пользователь не найден.' });
    }

    await user.update(updates);

    // Исключаем хеш пароля из ответа
    const { passwordHash, ...userWithoutPassword } = user.toJSON();
    logger.info(`[User Mgmt] Обновлен пользователь ID ${id}: ${JSON.stringify(updates)}`);
    res.status(200).json(userWithoutPassword);
  } catch (error) {
    logger.error(`[User Mgmt] Ошибка при обновлении пользователя ID ${id}: ${error.message}`);
    next(error);
  }
};

// Смена пароля пользователя
const changePassword = async (req, res, next) => {
  const { id } = req.params;
  const { newPassword } = req.body;

  try {
    const user = await User.findByPk(id);
    if (!user) {
       logger.warn(`[User Mgmt] Попытка сменить пароль несуществующему пользователю: ID=${id}`);
      return res.status(404).json({ message: 'Пользователь не найден.' });
    }

    // Обновляем поле passwordHash, хук beforeUpdate захеширует его
    await user.update({ passwordHash: newPassword });

    logger.info(`[User Mgmt] Пароль для пользователя ID ${id} успешно изменен.`);
    res.status(200).json({ message: 'Пароль успешно изменен.' });
  } catch (error) {
    logger.error(`[User Mgmt] Ошибка при смене пароля для пользователя ID ${id}: ${error.message}`);
    next(error);
  }
};

// Удаление пользователя
const deleteUser = async (req, res, next) => {
  const { id } = req.params;
  try {
    const user = await User.findByPk(id);
    if (!user) {
       logger.warn(`[User Mgmt] Попытка удалить несуществующего пользователя: ID=${id}`);
      return res.status(404).json({ message: 'Пользователь не найден.' });
    }

    await user.destroy();
    logger.info(`[User Mgmt] Пользователь ID ${id} (username: ${user.username}) удален.`);
    res.status(200).json({ message: 'Пользователь успешно удален.' });
  } catch (error) {
    logger.error(`[User Mgmt] Ошибка при удалении пользователя ID ${id}: ${error.message}`);
    next(error);
  }
};

module.exports = {
  getAllUsers,
  createUser,
  getUserById,
  updateUser,
  changePassword,
  deleteUser,
};