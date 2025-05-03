// src/middlewares/errorHandler.js

const logger = require('../utils/logger');
// Импортируем специфичные типы ошибок Sequelize
const { ValidationError, UniqueConstraintError, ForeignKeyConstraintError, DatabaseError } = require('sequelize');

const errorHandler = (err, req, res, next) => {
  // 1. Логируем полную ошибку на сервере в любом случае
  // Добавляем имя ошибки и статус (если есть) для лучшего контекста в логах
  logger.error(`ErrorHandler: ${err.name || 'Error'} - ${err.message}`, {
    stack: err.stack,
    status: err.statusCode, // Логируем кастомный статус, если он есть
    details: err.details || null // Логируем доп. детали, если есть
  });

  // 2. Обработка ошибок валидации Sequelize
  if (err instanceof ValidationError) {
    const errors = err.errors.map(e => ({
      msg: e.message, // Сообщение от валидатора Sequelize
      param: e.path,  // Поле, которое не прошло валидацию
      value: e.value, // Значение, которое не прошло валидацию
      type: e.type    // Тип ошибки валидации
    }));
    // Ошибка валидации - это ошибка клиента (400)
    return res.status(400).json({ message: 'Ошибка валидации данных.', errors });
  }

  // 3. Обработка ошибки уникального ключа Sequelize
  if (err instanceof UniqueConstraintError) {
    // Конфликт данных (409)
    const field = err.errors && err.errors[0] ? err.errors[0].path : 'unknown field';
    const value = err.errors && err.errors[0] ? err.errors[0].value : 'unknown value';
    return res.status(409).json({ message: `Конфликт данных. Значение '${value}' для поля '${field}' уже существует.` });
  }

  // 4. Обработка ошибки внешнего ключа Sequelize
  if (err instanceof ForeignKeyConstraintError) {
    // Обычно это ошибка запроса клиента (400), т.к. ссылается на несуществующую запись
    return res.status(400).json({ message: `Ошибка связи данных: указана неверная ссылка (внешний ключ ${err.index || ''}).` });
  }

  // 5. Обработка других ошибок базы данных Sequelize
  if (err instanceof DatabaseError) {
      // Это скорее ошибка сервера (500), т.к. проблема с самой БД или запросом
      logger.error(`Database Error: ${err.original?.message || err.message}`); // Логируем оригинальную ошибку БД
      return res.status(500).json({ message: 'Ошибка базы данных на сервере.' });
  }

  // 6. Обработка кастомных ошибок с явно указанным statusCode (4xx)
  // Проверяем, что statusCode - это число в диапазоне 400-499
  if (err.statusCode && typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500) {
     // Доверяем сообщению из кастомной ошибки
     return res.status(err.statusCode).json({ message: err.message || 'Ошибка запроса.' });
  }

  // 7. Все остальные ошибки считаем серверными (500)
  // Не отправляем err.message клиенту в продакшене для 500 ошибок из соображений безопасности
  const genericErrorMessage = 'Внутренняя ошибка сервера.';
  const messageToSend = (process.env.NODE_ENV !== 'production' && err.message) ? err.message : genericErrorMessage;

  res.status(500).json({ message: messageToSend });
};

module.exports = errorHandler;