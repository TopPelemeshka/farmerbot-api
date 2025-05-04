// src/config/db.js

const { Sequelize } = require('sequelize');
const logger = require('../utils/logger');
require('dotenv').config();

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    dialect: 'postgres',
    logging: false,
    // Добавим опции для переподключения на уровне Sequelize (может не помочь при старте)
    retry: {
       max: 3, // Попробовать переподключиться 3 раза
       match: [ // Типы ошибок, при которых пытаться переподключиться
          /ECONNREFUSED/,
          /ETIMEDOUT/,
          /EHOSTUNREACH/,
          /ENETUNREACH/,
          /TimeoutError/,
          Sequelize.ConnectionError,
          Sequelize.ConnectionRefusedError,
          Sequelize.ConnectionTimedOutError
       ],
    }
  }
);

// --- ИЗМЕНЕННАЯ ФУНКЦИЯ ---
const connectDB = async (retries = 5, delay = 3000) => { // 5 попыток с задержкой 3 секунды
  for (let i = 1; i <= retries; i++) {
    try {
      await sequelize.authenticate();
      logger.info('Подключение к базе данных успешно установлено.');
      return; // Успешно подключились, выходим
    } catch (error) {
      logger.error(`Попытка ${i}/${retries}: Невозможно подключиться к базе данных: ${error.message}`);
      if (i === retries) {
        // Если это была последняя попытка, пробрасываем ошибку дальше
        logger.error('Исчерпаны все попытки подключения к БД. Завершение работы.');
        process.exit(1); // Или throw error; если нужно обработать выше
      }
      // Ждем перед следующей попыткой
      logger.info(`Ожидание ${delay / 1000} секунд перед следующей попыткой...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
};
// --- КОНЕЦ ИЗМЕНЕННОЙ ФУНКЦИИ ---

module.exports = { sequelize, connectDB };