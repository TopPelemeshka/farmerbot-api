// src/scripts/createApiKeys.js

const { sequelize } = require('../src/config/db');
const ApiKey = require('../src/models/apiKey');
const logger = require('../src/utils/logger'); // Импортируем логгер
require('../src/models'); // Импортируем все модели через index.js
require('dotenv').config();

const createApiKeys = async () => {
  try {
    await sequelize.sync({ alter: true });

    const apiKeysEnv = process.env.API_KEYS;

    if (!apiKeysEnv) {
      console.error('Переменная окружения API_KEYS не установлена.');
      logger.error('Переменная окружения API_KEYS не установлена.');
      process.exit(1);
    }

    const keysWithRoles = apiKeysEnv.split(',').map(item => item.trim());

    for (const keyWithRole of keysWithRoles) {
      const [key, role] = keyWithRole.split(':').map(part => part.trim());

      if (!key || !role) {
        console.error(`Некорректный формат для ключа и роли: "${keyWithRole}". Ожидается формат key:role.`);
        logger.error(`Некорректный формат для ключа и роли: "${keyWithRole}". Ожидается формат key:role.`);
        continue; // Пропускаем этот ключ и продолжаем
      }

      // Проверка допустимых ролей
      const validRoles = ['admin', 'management', 'read_only'];
      if (!validRoles.includes(role)) {
        console.error(`Недопустимая роль "${role}" для ключа "${key}". Допустимые роли: ${validRoles.join(', ')}.`);
        logger.error(`Недопустимая роль "${role}" для ключа "${key}". Допустимые роли: ${validRoles.join(', ')}.`);
        continue; // Пропускаем этот ключ и продолжаем
      }

      try {
        const [apiKeyInstance, created] = await ApiKey.findOrCreate({
          where: { key },
          defaults: { description: 'Predefined API key', role },
        });

        if (!created) {
          console.log(`Ключ "${key}" уже существует. Пропуск создания.`);
          logger.info(`Ключ "${key}" уже существует. Пропуск создания.`);
        } else {
          console.log(`Создан ключ: ${key} с ролью: ${role}`);
          logger.info(`Создан ключ: ${key} с ролью: ${role}`);
        }
      } catch (err) {
        console.error(`Ошибка при создании ключа "${key}":`, err.message);
        logger.error(`Ошибка при создании ключа "${key}": ${err.message}`);
      }
    }

    console.log('API-ключи обработаны.');
    logger.info('API-ключи обработаны.');
    process.exit(0);
  } catch (error) {
    console.error('Ошибка при добавлении API-ключей:', error);
    logger.error(`Ошибка при добавлении API-ключей: ${error.message}`);
    process.exit(1);
  }
};

createApiKeys();
