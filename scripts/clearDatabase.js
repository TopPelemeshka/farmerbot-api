// src/scripts/clearDatabase.js

const { sequelize } = require('../src/config/db');
const logger = require('../src/utils/logger'); // Импортируем логгер
require('dotenv').config();

// Важно: импортируем модели перед синхронизацией
const models = require('../src/models'); // Импортируем все модели через index.js

const clearDatabase = async () => {
  try {
    // Подключение к базе данных
    await sequelize.authenticate();
    logger.info('Подключение к базе данных успешно.');

    // Синхронизация моделей с базой данных с принудительным удалением таблиц
    await sequelize.sync({ force: true });
    logger.info('Все таблицы в базе данных были успешно удалены и воссозданы.');

    console.log('Все таблицы в базе данных были успешно удалены и воссозданы.');
    process.exit(0);
  } catch (error) {
    logger.error(`Ошибка при очистке базы данных: ${error.message}`);
    console.error('Ошибка при очистке базы данных:', error);
    process.exit(1);
  }
};

clearDatabase();