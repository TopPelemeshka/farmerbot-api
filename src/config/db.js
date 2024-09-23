const { Sequelize } = require('sequelize');
require('dotenv').config();

// Инициализация Sequelize
const sequelize = new Sequelize(
  process.env.DB_NAME,     // Имя базы данных
  process.env.DB_USER,     // Пользователь
  process.env.DB_PASSWORD, // Пароль
  {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    dialect: 'postgres',
    logging: false, // Отключить логирование SQL-запросов
  }
);

// Функция подключения к базе данных
const connectDB = async () => {
  try {
    await sequelize.authenticate();
    console.log('Подключение к базе данных успешно установлено.');
  } catch (error) {
    console.error('Невозможно подключиться к базе данных:', error);
    process.exit(1);
  }
};

module.exports = { sequelize, connectDB };
