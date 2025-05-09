// src/utils/configLoader.js
const fs = require('fs');
const path = require('path');
const logger = require('./logger');

const configCache = {}; // Кэш для загруженных конфигов

/**
 * Загружает JSON конфигурацию из файла.
 * @param {string} configName - Имя файла конфигурации без расширения (e.g., 'engine', 'storage').
 * @param {object} defaults - Объект со значениями по умолчанию.
 * @returns {object} Загруженная конфигурация (или дефолтная при ошибке).
 */
function loadConfig(configName, defaults = {}) {
  // Проверяем кэш
  if (configCache[configName]) {
    return configCache[configName];
  }

  const configFilePath = path.join(process.cwd(), 'configs', `${configName}.json`);
  let loadedConfig = { ...defaults }; // Начинаем с дефолтных значений

  try {
    const configDir = path.dirname(configFilePath);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
      logger.info(`[ConfigLoader] Создана директория: ${configDir}`);
    }

    if (!fs.existsSync(configFilePath)) {
      fs.writeFileSync(configFilePath, JSON.stringify(defaults, null, 2));
      logger.info(`[ConfigLoader] Создан файл ${configName}.json с дефолтными значениями.`);
    } else {
      const configJSON = fs.readFileSync(configFilePath, 'utf8');
      const parsedConfig = JSON.parse(configJSON);
      loadedConfig = { ...defaults, ...parsedConfig }; // Перезаписываем дефолтные загруженными

      // Перезаписываем файл, если структура изменилась
      if (JSON.stringify(loadedConfig, null, 2) !== JSON.stringify(parsedConfig, null, 2)) {
          fs.writeFileSync(configFilePath, JSON.stringify(loadedConfig, null, 2));
          logger.info(`[ConfigLoader] Файл ${configName}.json обновлен.`);
      }
    }
    logger.info(`[ConfigLoader] Конфигурация "${configName}" загружена.`);
  } catch (error) {
    logger.error(`[ConfigLoader] Ошибка загрузки конфигурации "${configName}" из ${configFilePath}: ${error.message}. Используются значения по умолчанию.`);
    loadedConfig = { ...defaults }; // Возвращаем дефолтные при любой ошибке
  }

  configCache[configName] = loadedConfig; // Кэшируем результат
  logger.debug(`[ConfigLoader] Возвращаемая конфигурация для "${configName}": ${JSON.stringify(loadedConfig)}`); // <-- Лог перед возвратом
  return loadedConfig;
}

module.exports = {
  loadConfig,
};