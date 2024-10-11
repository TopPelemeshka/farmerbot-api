// src/app.js

const express = require('express');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');
const path = require('path');
const { connectDB, sequelize } = require('./config/db');
const models = require('./models'); // Импорт моделей и определение ассоциаций
const { connectRabbitMQ } = require('./config/rabbitmq');
const { startCommandConsumer } = require('./consumers/commandConsumer');
const deviceRoutes = require('./routes/devices');
const { authenticate, authenticateFromEnv } = require('./middlewares/authenticate');
require('dotenv').config();

const app = express();

// Загрузка Swagger документации (если используется)
const swaggerDocument = YAML.load(path.join(__dirname, '..', 'swagger.yaml'));
console.log('Swagger документ загружен.');

// Middleware для логирования HTTP-запросов
app.use(morgan('combined'));

// Middleware для парсинга JSON
app.use(express.json());

// Подключаем middleware для логирования запросов
const requestLogger = require('./middlewares/requestLogger');
app.use(requestLogger);


// Маршруты документации Swagger (если используется)
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Главная страница
app.get('/', (req, res) => {
  res.send('Фермер-Бот API работает! Посетите /api-docs для документации.');
});


// Middleware для аутентификации API-ключа
// Выберите один из следующих вариантов:

// 1. Аутентификация через базу данных
app.use(authenticate);

// 2. Аутентификация через переменные окружения
// app.use(authenticateFromEnv);

// Маршруты API
app.use('/api/devices', deviceRoutes);



// Инициализация сервера
const startServer = async () => {
  try {
  await connectDB();
  await connectRabbitMQ();
  await startCommandConsumer(); // Запуск потребителя команд
  await sequelize.sync({ alter: true }); // Синхронизация моделей с базой данных

  const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => {
      console.log(`Сервер запущен на порту ${PORT}`);
    });
  } catch (error) {
    console.error('Ошибка при запуске сервера:', error);
    process.exit(1);
  }
};

startServer();
