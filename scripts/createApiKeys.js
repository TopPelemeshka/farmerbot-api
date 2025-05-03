// src/scripts/createApiKeys.js

const { sequelize } = require('../src/config/db');
const ApiKey = require('../src/models/apiKey');
const logger = require('../src/utils/logger'); // Импортируем логгер
require('../src/models'); // Импортируем все модели через index.js
require('dotenv').config();

// Утилита для маскирования ключа (показываем первые 4 символа)
const maskApiKey = (key) => {
  if (typeof key !== 'string' || key.length < 4) {
    return '***'; // Возвращаем заглушку, если ключ некорректный или слишком короткий
  }
  return key.substring(0, 4) + '...';
};

const createApiKeys = async () => {
  try {
    await sequelize.sync({ alter: true });

    const apiKeysEnv = process.env.API_KEYS;

    if (!apiKeysEnv) {
      // Не логируем значение переменной, так как она не установлена
      console.error('Переменная окружения API_KEYS не установлена.');
      logger.error('Переменная окружения API_KEYS не установлена.');
      process.exit(1);
    }

    const keysWithRoles = apiKeysEnv.split(',').map(item => item.trim());

    for (const keyWithRole of keysWithRoles) {
      const parts = keyWithRole.split(':'); // Разделяем на части
      const key = parts[0] ? parts[0].trim() : null;
      const role = parts[1] ? parts[1].trim() : null;
      const maskedKey = maskApiKey(key || ''); // Маскируем ключ для логов

      if (!key || !role) {
        // Логируем исходную строку, так как формат неверный
        console.error(`Некорректный формат для ключа и роли: "${keyWithRole}". Ожидается формат key:role.`);
        logger.error(`Некорректный формат для ключа и роли: "${keyWithRole}". Ожидается формат key:role.`);
        continue; // Пропускаем этот ключ и продолжаем
      }

      // Проверка допустимых ролей
      const validRoles = ['admin', 'management', 'read_only'];
      if (!validRoles.includes(role)) {
        // Логируем с МАСКИРОВАННЫМ ключом
        console.error(`Недопустимая роль "${role}" для ключа (Начало: ${maskedKey}). Допустимые роли: ${validRoles.join(', ')}.`);
        logger.error(`Недопустимая роль "${role}" для ключа (Начало: ${maskedKey}). Допустимые роли: ${validRoles.join(', ')}.`);
        continue; // Пропускаем этот ключ и продолжаем
      }

      try {
        // Используем полное значение ключа для поиска/создания в БД
        const [apiKeyInstance, created] = await ApiKey.findOrCreate({
          where: { key },
          defaults: { description: 'Predefined API key', role }, // is_enabled будет true по умолчанию из модели
        });

        if (!created) {
          // Логируем с МАСКИРОВАННЫМ ключом
          console.log(`Ключ (Начало: ${maskedKey}) уже существует. Пропуск создания.`);
          logger.info(`Ключ (Начало: ${maskedKey}) уже существует. Пропуск создания.`);
        } else {
          // Логируем с МАСКИРОВАННЫМ ключом
          console.log(`Создан ключ (Начало: ${maskedKey}) с ролью: ${role}`);
          logger.info(`Создан ключ (Начало: ${maskedKey}) с ролью: ${role}`);
        }
      } catch (err) {
        // Логируем с МАСКИРОВАННЫМ ключом
        console.error(`Ошибка при создании ключа (Начало: ${maskedKey}):`, err.message);
        logger.error(`Ошибка при создании ключа (Начало: ${maskedKey}): ${err.message}`);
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