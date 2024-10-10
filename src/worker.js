// src/worker.js

const { connectDB, sequelize } = require('./config/db'); // Импорт connectDB и sequelize
const { connectRabbitMQ } = require('./config/rabbitmq');
const { startCommandConsumer } = require('./consumers/commandConsumer');
const models = require('./models'); // Импорт моделей и определение ассоциаций
const { startScheduler } = require('./scheduler');

const startWorker = async () => {
    try {
    await connectDB();
    await sequelize.sync({ alter: true }); // Синхронизация моделей с базой данных
    await connectRabbitMQ();
    await startScheduler();

    startCommandConsumer();
    console.log('Воркер запущен и подключен к базе данных.');

    } catch (error) {
      console.error('Ошибка при запуске воркера:', error);
      process.exit(1);
    }
};

startWorker();
