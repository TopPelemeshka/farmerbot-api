// src/utils/configLoader.js
const fs = require('fs');
const path = require('path');
const logger = require('./logger');

const configCache = {}; // Кэш для загруженных конфигов

/**
 * Загружает JSON конфигурацию из файла.
 * @param {string} configName - Имя файла конфигурации без расширения (e.g., 'engine', 'storage').
 * @param {object} defaults - Объект со значениями по умолчанию.
 * @param {boolean} forceReload - Принудительно перезагрузить из файла, игнорируя кэш.
 * @returns {object} Загруженная конфигурация (или дефолтная при ошибке).
 */
function loadConfig(configName, defaults = {}, forceReload = false) { // Добавлен параметр forceReload
  // Для 'engine' всегда перезагружаем, если не указано обратное (чтобы API изменения подхватывались)
  const alwaysReload = configName === 'engine'; // <--- ИЗМЕНЕНИЕ

  if (!forceReload && !alwaysReload && configCache[configName]) { // <--- ИЗМЕНЕНИЕ
    return configCache[configName];
  }

  const configFilePath = path.join(process.cwd(), 'configs', `${configName}.json`);
  let loadedConfig = { ...defaults };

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
      loadedConfig = { ...defaults, ...parsedConfig };

      // Перезаписываем файл, если структура изменилась (добавились новые дефолтные поля из defaults)
      // или если загруженный конфиг не содержал всех дефолтных ключей
      let changed = false;
      for (const key in defaults) {
        if (parsedConfig[key] === undefined) {
          changed = true;
          break;
        }
      }
      if (changed || (Object.keys(loadedConfig).length > Object.keys(parsedConfig).length)) {
          fs.writeFileSync(configFilePath, JSON.stringify(loadedConfig, null, 2));
          logger.info(`[ConfigLoader] Файл ${configName}.json обновлен недостающими дефолтными значениями.`);
      }
    }
    logger.info(`[ConfigLoader] Конфигурация "${configName}" загружена из файла.`);
  } catch (error) {
    logger.error(`[ConfigLoader] Ошибка загрузки конфигурации "${configName}" из ${configFilePath}: ${error.message}. Используются значения по умолчанию.`);
    loadedConfig = { ...defaults };
    // Если файла не было и произошла ошибка при попытке его создать (маловероятно),
    // то просто работаем с дефолтными значениями в памяти.
  }

  if (!alwaysReload) { // <--- ИЗМЕНЕНИЕ
    configCache[configName] = loadedConfig;
  }
  logger.debug(`[ConfigLoader] Возвращаемая конфигурация для "${configName}": ${JSON.stringify(loadedConfig)}`);
  return loadedConfig;
}

module.exports = {
  loadConfig,
};