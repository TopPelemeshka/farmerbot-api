// src/middleware/requestLogger.js

const { RequestLog } = require('../models');
const logger = require('../utils/logger'); // Добавим логгер для ошибок в логгере
const maskData = require('../utils/maskData'); // Импортируем утилиту маскирования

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
      // Пытаемся распарсить как JSON, если это строка
      if (typeof responseBody === 'string') {
          try {
              parsedResponseBody = JSON.parse(responseBody);
          } catch (e) {
              // Если не JSON, оставляем как строку (но обрежем для лога БД, если слишком длинная)
              parsedResponseBody = responseBody.length > 1000 ? responseBody.substring(0, 1000) + '...' : responseBody;
          }
      } else {
          parsedResponseBody = responseBody;
      }
    } catch (err) {
        logger.warn(`Ошибка парсинга responseBody в requestLogger: ${err.message}`);
        parsedResponseBody = '[Не удалось обработать тело ответа]';
    }

    // Проверяем, является ли статус ответа ошибкой
    let errorMessage = null;
    if (res.statusCode >= 400) {
      // Пытаемся извлечь сообщение из JSON-ответа, если он есть
      if (typeof parsedResponseBody === 'object' && parsedResponseBody !== null && parsedResponseBody.message) {
        errorMessage = typeof parsedResponseBody.message === 'string' ? parsedResponseBody.message : JSON.stringify(parsedResponseBody.message);
      } else if (typeof parsedResponseBody === 'string') {
        errorMessage = parsedResponseBody; // Если ответ - просто строка ошибки
      }
      else {
        errorMessage = `HTTP ${res.statusCode}`; // Стандартное сообщение
      }
      // Обрежем слишком длинные сообщения об ошибках
      if (errorMessage && errorMessage.length > 255) {
          errorMessage = errorMessage.substring(0, 252) + '...';
      }
    }

    // --- МАСКИРОВАНИЕ ЧУВСТВИТЕЛЬНЫХ ДАННЫХ ---
    const maskedHeaders = maskData(req.headers);
    const maskedBody = maskData(req.body);
    const maskedResponseBody = maskData(parsedResponseBody);
    const maskedQuery = maskData(req.query);
    const maskedParams = maskData(req.params);
    // --- КОНЕЦ МАСКИРОВАНИЯ ---


    try {
      await RequestLog.create({
        method: req.method,
        url: req.originalUrl || req.url,
        headers: maskedHeaders, // Сохраняем замаскированные заголовки
        body: maskedBody,       // Сохраняем замаскированное тело запроса
        query: maskedQuery,     // Сохраняем замаскированные query параметры
        params: maskedParams,   // Сохраняем замаскированные path параметры
        statusCode: res.statusCode,
        responseTime: elapsedTimeInMs,
        responseBody: maskedResponseBody, // Сохраняем замаскированное тело ответа
        errorMessage: errorMessage,
      });
    } catch (err) {
      logger.error(`Ошибка при сохранении лога запроса: ${err.message}. URL: ${req.originalUrl}, Method: ${req.method}`);
      // Логируем сами данные в замаскированном виде в основной лог, если запись в БД не удалась
       logger.debug(`Не удалось сохранить в БД RequestLog: Headers: ${JSON.stringify(maskedHeaders)}, Body: ${JSON.stringify(maskedBody)}, Query: ${JSON.stringify(maskedQuery)}, Params: ${JSON.stringify(maskedParams)}, Response: ${JSON.stringify(maskedResponseBody)}`);
      // Не прерываем выполнение при ошибке логирования
    }
  });

  next();
};