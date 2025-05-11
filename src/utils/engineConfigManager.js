// src/utils/engineConfigManager.js
const fs = require('fs');
const path = require('path');
const logger = require('./logger');
const configLoader = require('./configLoader'); // Будем использовать его для первоначальной загрузки

const CONFIG_FILE_NAME = 'engine'; // Имя файла без .json
const CONFIG_FILE_PATH = path.join(process.cwd(), 'configs', `${CONFIG_FILE_NAME}.json`);

const DEFAULT_ENGINE_SETTINGS = {
  maxDataAgeMinutes: 60,
  globalStatusPollIntervalMinutes: 30,
  globalDataPollIntervalMinutes: 5,
  engineIntervalMs: 10000, // Это значение загружается при старте, но не меняется через API
};

// Текущие настройки будут загружаться через configLoader, который уже умеет создавать файл
// и использовать дефолтные значения. Нам нужна функция для обновления и сохранения.

/**
 * Получает текущие настройки движка.
 * @returns {Object} Текущие настройки.
 */
const getEngineSettings = () => {
  // configLoader кэширует результат, так что это будет эффективно
  return configLoader.loadConfig(CONFIG_FILE_NAME, DEFAULT_ENGINE_SETTINGS);
};

/**
 * Обновляет настройки движка и сохраняет их в файл.
 * @param {Object} newSettings - Объект с новыми настройками (могут быть не все поля).
 * @returns {Object} Обновленные и сохраненные настройки.
 * @throws {Error} Если не удалось сохранить настройки в файл.
 */
const updateEngineSettings = (newSettings) => {
  const currentSettings = getEngineSettings(); // Получаем актуальные или дефолтные
  const updatedSettings = { ...currentSettings };

  if (newSettings.maxDataAgeMinutes !== undefined) {
    const minutes = parseInt(newSettings.maxDataAgeMinutes, 10);
    if (!isNaN(minutes) && minutes >= 0) { // 0 отключает проверку
      updatedSettings.maxDataAgeMinutes = minutes;
    } else {
        logger.warn(`[EngineConfigManager] Попытка установить невалидное значение для maxDataAgeMinutes: ${newSettings.maxDataAgeMinutes}`);
    }
  }
  if (newSettings.globalStatusPollIntervalMinutes !== undefined) {
    const minutes = parseInt(newSettings.globalStatusPollIntervalMinutes, 10);
    if (!isNaN(minutes) && minutes >= 0) { // 0 отключает опрос
      updatedSettings.globalStatusPollIntervalMinutes = minutes;
    } else {
        logger.warn(`[EngineConfigManager] Попытка установить невалидное значение для globalStatusPollIntervalMinutes: ${newSettings.globalStatusPollIntervalMinutes}`);
    }
  }
  if (newSettings.globalDataPollIntervalMinutes !== undefined) {
    const minutes = parseInt(newSettings.globalDataPollIntervalMinutes, 10);
    if (!isNaN(minutes) && minutes >= 0) { // 0 отключает опрос
      updatedSettings.globalDataPollIntervalMinutes = minutes;
    } else {
        logger.warn(`[EngineConfigManager] Попытка установить невалидное значение для globalDataPollIntervalMinutes: ${newSettings.globalDataPollIntervalMinutes}`);
    }
  }
  // engineIntervalMs не обновляем через API

  try {
    const configDir = path.dirname(CONFIG_FILE_PATH);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }
    fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(updatedSettings, null, 2));
    logger.info(`[EngineConfigManager] Настройки движка сохранены в файл: ${CONFIG_FILE_PATH}. Новые значения: ${JSON.stringify(updatedSettings)}`);
    
    // Обновляем кэш в configLoader, если он используется для этого файла
    // В нашем случае configLoader кэширует, поэтому при следующем вызове getEngineSettings() он вернет уже обновленные данные из файла, если он был перезагружен.
    // Для немедленного эффекта в текущем процессе, можно обновить configCache в configLoader, но это усложнение.
    // Проще, чтобы scenarioEngine и scheduler перечитывали конфиг при каждом цикле/проверке.
    
    return { ...updatedSettings };
  } catch (error) {
    logger.error(`[EngineConfigManager] Ошибка сохранения настроек движка: ${error.message}`);
    throw new Error('Не удалось сохранить настройки движка в файл.');
  }
};

module.exports = {
  getEngineSettings,
  updateEngineSettings,
  DEFAULT_ENGINE_SETTINGS // Экспортируем для тестов
};