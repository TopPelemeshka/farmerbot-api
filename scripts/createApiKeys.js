// src/scripts/createApiKeys.js

const { sequelize } = require('../src/config/db');
const ApiKey = require('../src/models/apiKey');
require('dotenv').config();

const createApiKeys = async () => {
  try {
    await sequelize.sync();

    const keys = process.env.API_KEYS.split(',');
    for (const key of keys) {
      await ApiKey.findOrCreate({
        where: { key: key.trim() },
        defaults: { description: 'Predefined API key' },
      });
    }

    console.log('API-ключи добавлены в базу данных.');
    process.exit(0);
  } catch (error) {
    console.error('Ошибка при добавлении API-ключей:', error);
    process.exit(1);
  }
};

createApiKeys();
