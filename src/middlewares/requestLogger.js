// src/middleware/requestLogger.js

const { RequestLog } = require('../models');
const logger = require('../utils/logger'); // Добавим логгер для ошибок в логгере

module.exports = (req, res, next) => {
  const startHrTime = process.hrtime();

  // Сохраняем оригинальные методы res.send и res.json
  const originalSend = res.send;
  const originalJson = res.json;

  let responseBody = null;

  // Переопределяем res.send
  res.send = function (body) {
    responseBody = body;
    return originalSend.apply(this, arguments);
  };

  // Переопределяем res.json
  res.json = function (body) {
    responseBody = body;
    return originalJson.apply(this, arguments);
  };

  res.on('finish', async () => {
    const elapsedHrTime = process.hrtime(startHrTime);
    const elapsedTimeInMs = elapsedHrTime[0] * 1000 + elapsedHrTime[1] / 1e6;

    // Обрабатываем тело ответа
    let parsedResponseBody = null;
    try {
      parsedResponseBody = typeof responseBody === 'string' ? JSON.parse(responseBody) : responseBody;
    } catch (err) {
      // Если тело ответа не JSON, сохраняем как строку
      parsedResponseBody = responseBody;
    }

    // Проверяем, является ли статус ответа ошибкой
    let errorMessage = null;
    if (res.statusCode >= 400) {
      if (parsedResponseBody && parsedResponseBody.message) {
        errorMessage = parsedResponseBody.message;
      } else {
        errorMessage = `HTTP ${res.statusCode}`;
      }
    }

    // Фильтрация чувствительных заголовков
    const sensitiveHeaders = ['authorization', 'cookie'];
    const filteredHeaders = { ...req.headers };
    sensitiveHeaders.forEach((header) => {
      if (filteredHeaders[header]) {
        filteredHeaders[header] = '***';
      }
    });

    try {
      await RequestLog.create({
        method: req.method,
        url: req.originalUrl || req.url,
        headers: filteredHeaders,
        body: req.body,
        query: req.query,
        params: req.params,
        statusCode: res.statusCode,
        responseTime: elapsedTimeInMs,
        responseBody: parsedResponseBody,
        errorMessage: errorMessage,
      });
    } catch (err) {
      logger.error(`Ошибка при сохранении лога запроса: ${err.message}`);
      // Не прерываем выполнение при ошибке логирования
    }
  });

  next();
};

