// src/utils/logger.js

const { createLogger, format, transports } = require('winston');
const path = require('path');
const DailyRotateFile = require('winston-daily-rotate-file');

// Создание транспортов для ротации файлов
const errorRotateTransport = new DailyRotateFile({
  filename: path.join(__dirname, '../../logs/error-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  level: 'error',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '14d', // Хранить логи за последние 14 дней
});

const combinedRotateTransport = new DailyRotateFile({
  filename: path.join(__dirname, '../../logs/combined-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  level: 'info',
  zippedArchive: true,
  maxSize: '20m',
  maxFiles: '30d', // Хранить логи за последние 30 дней
});

// Создание логгера с настройками
const logger = createLogger({
  level: process.env.LOG_LEVEL || 'info', // Уровень по умолчанию 'info'
  format: format.combine(
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.printf(
      (info) => `${info.timestamp} [${info.level.toUpperCase()}]: ${info.message}`
    )
  ),
  transports: [
    // Логирование в консоль
    new transports.Console(),

    // Ротация логов ошибок
    errorRotateTransport,

    // Ротация всех логов
    combinedRotateTransport,
  ],
});

module.exports = logger;
