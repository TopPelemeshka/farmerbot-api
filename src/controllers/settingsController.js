// src/controllers/settingsController.js

const retentionManager = require('../utils/retentionManager');
const engineConfigManager = require('../utils/engineConfigManager'); // <-- ДОБАВЛЕНО
const logger = require('../utils/logger');

/**
 * Получение текущих настроек хранения данных.
 */
const getRetentionSettings = async (req, res, next) => { // Добавляем next
  try {
    const settings = retentionManager.getRetentionSettings();
    res.status(200).json(settings);
  } catch (error) {
    logger.error(`Ошибка при получении настроек хранения: ${error.message}`);
    next(error); // Передаем в централизованный обработчик
  }
};

/**
 * Обновление настроек хранения данных.
 */
const updateRetentionSettings = async (req, res, next) => { // Добавляем next
  try {
    const newSettings = req.body;
    const updatedSettings = retentionManager.updateRetentionSettings(newSettings);
    res.status(200).json(updatedSettings);
  } catch (error) {
    logger.error(`Ошибка при обновлении настроек хранения: ${error.message}`);
    next(error); // Передаем в централизованный обработчик
  }
};

// --- НОВЫЕ ФУНКЦИИ ---
/**
 * Получение текущих настроек движка.
 */
const getEngineSettings = async (req, res, next) => {
  try {
    const settings = engineConfigManager.getEngineSettings();
    res.status(200).json(settings);
  } catch (error) {
    logger.error(`Ошибка при получении настроек движка: ${error.message}`);
    next(error);
  }
};

/**
 * Обновление настроек движка.
 */
const updateEngineSettings = async (req, res, next) => {
  try {
    const newSettings = req.body;
    const updatedSettings = engineConfigManager.updateEngineSettings(newSettings);
    res.status(200).json({
        message: "Настройки движка обновлены и сохранены.",
        settings: updatedSettings
    });
  } catch (error) {
    logger.error(`Ошибка при обновлении настроек движка: ${error.message}`);
    next(error);
  }
};
// --- КОНЕЦ НОВЫХ ФУНКЦИЙ ---

module.exports = {
  getRetentionSettings,
  updateRetentionSettings,
  getEngineSettings,        // <-- ДОБАВЛЕНО
  updateEngineSettings,     // <-- ДОБАВЛЕНО
};