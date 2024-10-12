// src/worker.js

const { connectDB, sequelize } = require('./config/db'); // Импорт connectDB и sequelize
const { connectRabbitMQ } = require('./config/rabbitmq');
const { startCommandConsumer } = require('./consumers/commandConsumer');
const { startScheduler } = require('./scheduler');
const logger = require('./utils/logger'); // Импортируем логгер

const startWorker = async () => {
    try {
        logger.info('[worker] Запрос на подключение к базе данных.');
        await connectDB();

        logger.info('[worker] Запрос на синхронизацию схемы базы данных.');
        await sequelize.sync({ alter: true });

        logger.info('[worker] Запрос на подключение к RabbitMQ.');
        await connectRabbitMQ();

        logger.info('Запрос на запуск планировщика задач.');
        await startScheduler();

        logger.info('Запрос на запуск потребитель команд.');
        await startCommandConsumer();

        logger.info('Воркер полностью запущен и готов к работе.');
    } catch (error) {
        logger.error(`Ошибка при запуске воркера: ${error.message}`);
        process.exit(1);
    }
};

startWorker();
