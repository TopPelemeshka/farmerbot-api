// src/app.js

const express = require('express');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');
const path = require('path');
const { connectDB, sequelize } = require('./config/db');
const models = require('./models'); // Импорт моделей и определение ассоциаций
const { connectRabbitMQ } = require('./config/rabbitmq');
const deviceRoutes = require('./routes/devices');
const statisticsRoutes = require('./routes/statistics');
const authRoutes = require('./routes/auth');
const keysRoutes = require('./routes/keys');
const photosRoutes = require('./routes/photos');
const { authenticate} = require('./middlewares/authenticate');
const errorHandler = require('./middlewares/errorHandler'); // Импорт обработчика ошибок
const logger = require('./utils/logger'); // Импорт логгера
const storageRoutes = require('./routes/storage');
const scenarioRoutes = require('./routes/scenarios');
require('dotenv').config();

const app = express();

// Загрузка Swagger документации (если используется)
const swaggerDocument = YAML.load(path.join(__dirname, '..', 'swagger.yaml'));
logger.info('Swagger документ загружен.');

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
  res.send('FarmerBot API работает! Посетите /api-docs для документации.');
});

// Middleware для обслуживания статических файлов
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

// Middleware для аутентификации API-ключа
// Аутентификация через базу данных
app.use(authenticate);
app.use('/api', keysRoutes);
app.use('/api', authRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/statistics', statisticsRoutes);
app.use('/api/photos', photosRoutes);
app.use('/api/storage', storageRoutes);
app.use('/api/scenarios', scenarioRoutes);

// Централизованный обработчик ошибок (должен быть подключён после всех маршрутов)
app.use(errorHandler);

// Инициализация сервера
const startServer = async () => {
  try {
    logger.info('[app] Запрос на подключение к базе данных.');
    await connectDB();

    logger.info('[app] Запрос на подключение к RabbitMQ.');
    await connectRabbitMQ();

    logger.info('[app] Запрос на синхронизацию схемы базы данных.');
    await sequelize.sync({ alter: true });
    logger.info('[app] Синхронизация схемы БД завершена.');

    const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => {
      logger.info(`Сервер запущен на порту ${PORT}`);
    });
  } catch (error) {
    logger.error(`Ошибка при запуске сервера: ${error.message}`);
    process.exit(1);
  }
};

startServer();
