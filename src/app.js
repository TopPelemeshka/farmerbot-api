// src/app.js

const express = require('express');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');
const path = require('path');
const rateLimit = require('express-rate-limit'); // Импорт rate-limit
const helmet = require('helmet'); // Импорт helmet
const cors = require('cors'); // Импорт cors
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
const logRoutes = require('./routes/logs');
const notificationRoutes = require('./routes/notifications');
const settingsRoutes = require('./routes/settings');
const userRoutes = require('./routes/users'); // Импорт роутов управления пользователями
const authorize = require('./middlewares/authorize'); // Middleware для ролей API ключа
const https = require('https'); // <--- ДОБАВИТЬ
const fs = require('fs');
require('dotenv').config();

const app = express();

// Применение Helmet для установки базовых заголовков безопасности
// Должно быть одним из первых middleware
app.use(helmet());
logger.info('Helmet middleware initialized.');

// Настройка CORS
const corsAllowedOriginsEnv = process.env.CORS_ALLOWED_ORIGINS;
let allowedOrigins = false; // По умолчанию CORS отключен

if (corsAllowedOriginsEnv) {
  allowedOrigins = corsAllowedOriginsEnv.split(',').map(origin => origin.trim()).filter(origin => origin); // Убираем пустые строки
  if (allowedOrigins.length > 0) {
    const corsOptions = {
      origin: allowedOrigins,
      methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
      allowedHeaders: ['Content-Type', 'x-api-key'], // Указываем разрешенные заголовки
    };
    app.use(cors(corsOptions));
    logger.info(`CORS middleware initialized. Allowed Origins: ${allowedOrigins.join(', ')}`);
  } else {
    logger.warn('CORS_ALLOWED_ORIGINS указана, но не содержит валидных адресов. CORS будет отключен.');
    allowedOrigins = false; // Сбрасываем, если после trim не осталось валидных адресов
  }
} else {
  logger.warn('CORS_ALLOWED_ORIGINS не установлена в .env. CORS-запросы будут блокироваться браузером.');
}


// Загрузка Swagger документации
const swaggerDocument = YAML.load(path.join(__dirname, '..', 'swagger.yaml'));
logger.info('Swagger документ загружен.');

// Middleware для логирования HTTP-запросов
app.use(morgan('combined'));

// Middleware для парсинга JSON
app.use(express.json());

// Подключаем middleware для логирования запросов
const requestLogger = require('./middlewares/requestLogger');
app.use(requestLogger);

// Настройка Rate Limiter для API маршрутов
const apiLimiter = rateLimit({
	windowMs: 10 * 60 * 1000, // 10 минут
	max: 500000, // Максимум 500000 запросов с одного IP за 10 минут
	standardHeaders: true, // Включает заголовки `RateLimit-*`
	legacyHeaders: false, // Отключает старые заголовки `X-RateLimit-*`
    message: 'Слишком много запросов, попробуйте позже.', // Сообщение при превышении лимита
    // Группируем запросы по IP-адресу, так как лимитер применяется до аутентификации
    keyGenerator: (req, res) => {
        return req.ip; // Используем IP адрес клиента
    },
    handler: (req, res, next, options) => {
        logger.warn(`Rate limit exceeded for IP: ${req.ip}. URL: ${req.url}`);
        res.status(options.statusCode).send(options.message);
    }
});

// Применяем Rate Limiter ко всем /api маршрутам ПЕРЕД аутентификацией
app.use('/api', apiLimiter);
logger.info('Rate limiting middleware applied to /api routes.');


// Маршруты документации Swagger
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Главная страница
app.get('/', (req, res) => {
  res.send('FarmerBot API работает! Посетите /api-docs для документации.');
});

// Middleware для обслуживания статических файлов (например, для загруженных фото)
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

// Маршруты аутентификации пользователя (логин, валидация JWT) - НЕ требуют API-ключа
app.use('/api', authRoutes); // Подключаем authRoutes ДО middleware authenticate

// Middleware для аутентификации API-ключа (применяется ко ВСЕМ последующим /api/* маршрутам)
app.use('/api', authenticate); // <--- ПРИМЕНЯЕМ ЗДЕСЬ

// Маршрут для получения информации о текущем API-ключе (ТРЕБУЕТ API-КЛЮЧА)
app.get('/api/keyinfo', (req, res) => {
  // Теперь req.apiKey гарантированно существует благодаря middleware authenticate
  if (!req.apiKey) {
       // Эта проверка избыточна, т.к. authenticate уже должен был отработать,
       // но оставляем на всякий случай для ясности
       logger.error("[/api/keyinfo] Ошибка: req.apiKey отсутствует после authenticate middleware!");
       return res.status(500).json({ message: "Внутренняя ошибка сервера: аутентификация не удалась." });
  }
  const { key, role } = req.apiKey;
  res.status(200).json({
      valid: true, // Ключ валиден и активен, иначе authenticate бы не пропустил
      key,
      role,
  });
});

// Маршруты API, ТРЕБУЮЩИЕ API-КЛЮЧА
app.use('/api', keysRoutes); // Маршруты для управления ключами
app.use('/api/devices', deviceRoutes);
app.use('/api/statistics', statisticsRoutes);
app.use('/api/photos', photosRoutes);
app.use('/api/storage', storageRoutes);
app.use('/api/scenarios', scenarioRoutes);
app.use('/api/logs', logRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api', settingsRoutes);

// Маршруты API для управления пользователями (защищены admin API-ключом)
app.use('/api/admin', authorize(['admin']), userRoutes); // Применяем authorize здесь

// Централизованный обработчик ошибок (должен быть подключён после всех маршрутов)
app.use(errorHandler);

const httpsOptions = {};
const certPath = path.join(__dirname, '..', 'certs', 'server.crt');
const keyPath = path.join(__dirname, '..', 'certs', 'server.key');

try {
    if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
        httpsOptions.key = fs.readFileSync(keyPath);
        httpsOptions.cert = fs.readFileSync(certPath);
        logger.info('SSL сертификат и ключ успешно загружены.');
    } else {
        logger.warn('Файлы SSL сертификата и/или ключа не найдены в директории ./certs/');
        logger.warn('Сервер будет запущен по HTTP. Для HTTPS создайте сертификаты.');
        // Оставляем httpsOptions пустым, если файлы не найдены
    }
} catch (error) {
    logger.error(`Ошибка при чтении файлов SSL: ${error.message}`);
    // Оставляем httpsOptions пустым при ошибке чтения
}


// Инициализация сервера
const startServer = async () => {
  try {
    logger.info('[app] Запрос на подключение к базе данных.');
    await connectDB();

    logger.info('[app] Запрос на подключение к RabbitMQ.');
    await connectRabbitMQ();

    logger.info('[app] Запрос на синхронизацию схемы базы данных.');
    await sequelize.sync({ alter: true }); // Используем alter: true для добавления новых полей без удаления таблиц
    logger.info('[app] Синхронизация схемы БД завершена.');

    const PORT = process.env.PORT || 3000;

    if (httpsOptions.key && httpsOptions.cert) {
        https.createServer(httpsOptions, app).listen(PORT, '0.0.0.0', () => { // <--- ДОБАВЛЕН ХОСТ '0.0.0.0'
            logger.info(`Сервер HTTPS запущен на порту ${PORT}`); // <-- Обновлено сообщение
        });
    } else {
        // Запуск HTTP сервера, если сертификаты не найдены
        app.listen(PORT, () => {
            logger.warn(`ЗАПУСК В РЕЖИМЕ HTTP (сертификаты не найдены). Сервер запущен на порту ${PORT}`);
        });
    }

  } catch (error) {
    logger.error(`Ошибка при запуске сервера: ${error.message}`);
    process.exit(1);
  }
};

startServer();