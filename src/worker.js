// src/worker.js

const { connectDB, sequelize } = require('./config/db'); // Импорт connectDB и sequelize
const { connectRabbitMQ } = require('./config/rabbitmq');
const { startCommandConsumer } = require('./consumers/commandConsumer');
const { startScheduler } = require('./scheduler'); // Оставляем старый планировщик
const { startEngine: startScenarioEngine } = require('./services/scenarioEngine'); // <-- Импортируем движок сценариев
const logger = require('./utils/logger'); // Импортируем логгер

const startWorker = async () => {
    try {
        logger.info('[worker] Запрос на подключение к базе данных.');
        await connectDB();

        logger.info('[worker] Запрос на синхронизацию схемы базы данных.');
        // Используем { alter: true } для добавления новой таблицы без удаления существующих
        await sequelize.sync({ alter: true });
        logger.info('[worker] Синхронизация схемы БД завершена.');


        logger.info('[worker] Запрос на подключение к RabbitMQ.');
        await connectRabbitMQ();

        logger.info('[worker] Запрос на запуск старого планировщика задач (Schedules).');
        await startScheduler(); // Старый планировщик остается

        logger.info('[worker] Запрос на запуск движка сценариев (Scenarios).');
        startScenarioEngine(); // <-- Запускаем новый движок

        logger.info('[worker] Запрос на запуск потребителя команд.');
        await startCommandConsumer();

        logger.info('[worker] Воркер полностью запущен и готов к работе.');
    } catch (error) {
        logger.error(`Ошибка при запуске воркера: ${error.message}`, error.stack);
        process.exit(1);
    }
};

startWorker();

// Обработка сигналов для корректного завершения
process.on('SIGTERM', () => {
  logger.info('Получен сигнал SIGTERM. Завершение работы воркера...');
  // Здесь можно добавить логику остановки движка и потребителя, если нужно
  process.exit(0);
});

process.on('SIGINT', () => {
  logger.info('Получен сигнал SIGINT. Завершение работы воркера...');
  process.exit(0);
});