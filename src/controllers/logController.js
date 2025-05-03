// src/controllers/logController.js

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const logger = require('../utils/logger');

const LOG_LINE_REGEX = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) \[(.+)\]: (.*)$/;

const getLogs = async (req, res) => {
  try {
    const {
      date,
      level,
      page = 1,
      limit = 50,
    } = req.query;

    let targetDate;
    let logFilePath;
    let logFileName;

    // --- ИЗМЕНЕНИЕ ЛОГИКИ ОПРЕДЕЛЕНИЯ ФАЙЛА ---
    if (date) {
      // Если дата запрошена явно
      targetDate = date; // Используем дату из запроса
      logFileName = `combined-${targetDate}.log`;
      logFilePath = path.join(process.cwd(), 'logs', logFileName);
      logger.info(`Запрос логов для ЯВНО указанной даты: ${targetDate}. Путь: ${logFilePath}`);

      // Проверяем существование файла ТОЛЬКО если дата была указана явно
      if (!fs.existsSync(logFilePath)) {
        logger.warn(`Файл логов не найден для ЯВНО указанной даты: ${logFilePath}`);
        return res.status(404).json({ message: `Файл логов для даты ${targetDate} не найден.` });
      }
    } else {
      // Если дата не указана, используем текущую
      targetDate = new Date().toISOString().slice(0, 10);
      logFileName = `combined-${targetDate}.log`;
      logFilePath = path.join(process.cwd(), 'logs', logFileName);
      logger.info(`Запрос логов для ТЕКУЩЕЙ даты (по умолчанию): ${targetDate}. Путь: ${logFilePath}`);

      // Если файла за сегодня нет (например, еще не было логов), возвращаем пустой результат, а не 404
      if (!fs.existsSync(logFilePath)) {
        logger.info(`Файл логов для ТЕКУЩЕЙ даты (${targetDate}) не найден. Возвращаем пустой результат.`);
        return res.status(200).json({
          total: 0,
          page: 1,
          limit: limit,
          totalPages: 0,
          logFilePath: logFilePath,
          logs: [],
        });
      }
    }
    // --- КОНЕЦ ИЗМЕНЕНИЯ ЛОГИКИ ---

    // Чтение и обработка файла (остается без изменений)
    const logContent = fs.readFileSync(logFilePath, 'utf8');
    const lines = logContent.split('\n');
    const allParsedLogs = [];

    for (const line of lines) {
      if (!line.trim()) continue;
      const match = line.match(LOG_LINE_REGEX);
      if (match) {
        allParsedLogs.push({
          timestamp: match[1],
          level: match[2].toLowerCase(),
          message: match[3],
        });
      } else {
        allParsedLogs.push({
          timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
          level: 'unknown',
          message: line,
        });
        logger.warn(`Не удалось распарсить строку лога: "${line.substring(0, 100)}..."`);
      }
    }

    const filteredLogs = level
      ? allParsedLogs.filter(log => log.level === level)
      : allParsedLogs;

    const totalFilteredLogs = filteredLogs.length;
    const totalPages = Math.ceil(totalFilteredLogs / limit);
    const offset = (page - 1) * limit;
    const paginatedLogs = filteredLogs.slice(offset, offset + limit);

    logger.info(`Возвращено ${paginatedLogs.length} записей логов (страница ${page}/${totalPages}) для файла ${logFileName}`);

    res.status(200).json({
      total: totalFilteredLogs,
      page: page,
      limit: limit,
      totalPages: totalPages,
      logFilePath: logFilePath,
      logs: paginatedLogs,
    });

  } catch (error) {
    logger.error(`Ошибка при получении логов: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера при чтении логов.' });
  }
};

module.exports = {
  getLogs,
};