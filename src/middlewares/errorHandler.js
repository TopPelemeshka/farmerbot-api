// src/middlewares/errorHandler.js

const logger = require('../utils/logger');

const errorHandler = (err, req, res, next) => {
  logger.error(`Unhandled Error: ${err.message}`);
  res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
};

module.exports = errorHandler;
