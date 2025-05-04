// src/models/user.js
const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');
const bcrypt = require('bcrypt');
const logger = require('../utils/logger');

const User = sequelize.define('User', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  username: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: {
      msg: 'Имя пользователя уже занято.' // Сообщение об ошибке для уникальности
    },
    validate: {
      notEmpty: { msg: 'Имя пользователя не может быть пустым.' },
      len: {
        args: [3, 50],
        msg: 'Имя пользователя должно содержать от 3 до 50 символов.'
      }
    }
  },
  passwordHash: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  role: {
    type: DataTypes.ENUM('admin', 'management', 'read_only'),
    allowNull: false,
    defaultValue: 'read_only',
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
    comment: 'Флаг активности пользователя',
  },
}, {
  tableName: 'users', // Явно указываем имя таблицы
  timestamps: true, // createdAt, updatedAt
  hooks: {
    // Хешируем пароль перед созданием пользователя
    beforeCreate: async (user) => {
      if (user.passwordHash) { // Хешируем только если пароль предоставлен (не хэш)
         // Проверяем, не является ли строка уже хешем (очень простая проверка)
         if (!user.passwordHash.startsWith('$2b$')) {
            const salt = await bcrypt.genSalt(10);
            user.passwordHash = await bcrypt.hash(user.passwordHash, salt);
            logger.debug(`[User Model] Пароль для ${user.username} захеширован перед созданием.`);
         } else {
            logger.warn(`[User Model] Попытка захешировать уже захешированный пароль для ${user.username} при создании.`);
         }
      } else {
          throw new Error('Пароль не может быть пустым при создании пользователя.');
      }
    },
    // Хешируем пароль перед обновлением, если он изменился
    beforeUpdate: async (user) => {
      // Проверяем, изменилось ли поле passwordHash и не является ли оно уже хешем
      if (user.changed('passwordHash') && user.passwordHash && !user.passwordHash.startsWith('$2b$')) {
        const salt = await bcrypt.genSalt(10);
        user.passwordHash = await bcrypt.hash(user.passwordHash, salt);
        logger.debug(`[User Model] Пароль для ${user.username} захеширован перед обновлением.`);
      } else if (user.changed('passwordHash') && user.passwordHash && user.passwordHash.startsWith('$2b$')) {
         logger.warn(`[User Model] Попытка захешировать уже захешированный пароль для ${user.username} при обновлении.`);
      } else if (user.changed('passwordHash') && !user.passwordHash) {
         // Возможно, стоит запретить установку пустого пароля при обновлении
         logger.warn(`[User Model] Попытка установить пустой пароль для ${user.username} при обновлении.`);
         // Можно выбросить ошибку или оставить как есть, в зависимости от логики
         // throw new Error('Пароль не может быть пустым при обновлении.');
      }
    },
  },
});

// Метод для сравнения пароля
User.prototype.validatePassword = async function (password) {
  return bcrypt.compare(password, this.passwordHash);
};

module.exports = User;