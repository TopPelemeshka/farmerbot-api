// src/controllers/logController.js

const fs = require('fs');
const path = require('path');
const readline = require('readline'); // <--- Импорт readline
const logger = require('../utils/logger');

const LOG_LINE_REGEX = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) \[(.+)\]: (.*)$/;

const getLogs = async (req, res) => {
  try {
    const {
      date,
      level,
      page = 1, // Default page 1
      limit = 50, // Default limit 50
    } = req.query;

    const currentPage = Math.max(1, parseInt(page, 10)); // Ensure page >= 1
    const currentLimit = Math.max(1, Math.min(200, parseInt(limit, 10))); // Ensure limit is within bounds

    let targetDate;
    let logFilePath;
    let logFileName;

    // --- Логика определения файла (остается без изменений) ---
    if (date) {
      targetDate = date;
      logFileName = `combined-${targetDate}.log`;
      logFilePath = path.join(process.cwd(), 'logs', logFileName);
      logger.info(`Запрос логов для ЯВНО указанной даты: ${targetDate}. Путь: ${logFilePath}`);

      if (!fs.existsSync(logFilePath)) {
        logger.warn(`Файл логов не найден для ЯВНО указанной даты: ${logFilePath}`);
        return res.status(404).json({ message: `Файл логов для даты ${targetDate} не найден.` });
      }
    } else {
      targetDate = new Date().toISOString().slice(0, 10);
      logFileName = `combined-${targetDate}.log`;
      logFilePath = path.join(process.cwd(), 'logs', logFileName);
      logger.info(`Запрос логов для ТЕКУЩЕЙ даты (по умолчанию): ${targetDate}. Путь: ${logFilePath}`);

      if (!fs.existsSync(logFilePath)) {
        logger.info(`Файл логов для ТЕКУЩЕЙ даты (${targetDate}) не найден. Возвращаем пустой результат.`);
        return res.status(200).json({
          total: 0,
          page: 1,
          limit: currentLimit,
          totalPages: 0,
          logFilePath: logFilePath,
          logs: [],
        });
      }
    }
    // --- Конец логики определения файла ---

    // --- ИЗМЕНЕНИЕ: Используем readline для чтения файла ---
    const fileStream = fs.createReadStream(logFilePath);
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity, // Handle different line endings
    });

    const filteredLogs = [];
    // Читаем файл и фильтруем строки на лету
    for await (const line of rl) {
      if (!line.trim()) continue;

      let parsedLog = null;
      const match = line.match(LOG_LINE_REGEX);
      if (match) {
        parsedLog = {
          timestamp: match[1],
          level: match[2].toLowerCase(),
          message: match[3],
        };
      } else {
        parsedLog = {
          // Попытаемся вытащить дату, если она есть в начале, иначе используем дату файла
          timestamp: line.match(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/)?.[0] || `${targetDate} 00:00:00`,
          level: 'unknown',
          message: line,
        };
      }

      // Применяем фильтр по уровню, если он есть
      if (!level || parsedLog.level === level) {
        filteredLogs.push(parsedLog);
      }
    }
    // Важно: закрываем файловый поток после чтения
    fileStream.close();
    // --- КОНЕЦ ИЗМЕНЕНИЯ ---

    const totalFilteredLogs = filteredLogs.length;
    const totalPages = Math.ceil(totalFilteredLogs / currentLimit);
    const offset = (currentPage - 1) * currentLimit;
    // Применяем пагинацию к отфильтрованному массиву
    const paginatedLogs = filteredLogs.slice(offset, offset + currentLimit);

    // Корректируем номер страницы, если он оказался за пределами после фильтрации
    const finalPage = Math.min(currentPage, totalPages || 1);

    logger.info(`Возвращено ${paginatedLogs.length} записей логов (страница ${finalPage}/${totalPages}) для файла ${logFileName}`);

    res.status(200).json({
      total: totalFilteredLogs,
      page: finalPage, // Возвращаем скорректированную страницу
      limit: currentLimit,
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