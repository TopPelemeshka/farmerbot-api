// src/controllers/settingsController.js

const retentionManager = require('../utils/retentionManager');
const logger = require('../utils/logger');

/**
 * Получение текущих настроек хранения данных.
 */
const getRetentionSettings = async (req, res) => {
  try {
    const settings = retentionManager.getRetentionSettings();
    res.status(200).json(settings);
  } catch (error) {
    logger.error(`Ошибка при получении настроек хранения: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Обновление настроек хранения данных.
 */
const updateRetentionSettings = async (req, res) => {
  try {
    const newSettings = req.body;
    const updatedSettings = retentionManager.updateRetentionSettings(newSettings);

    // Проверяем, были ли сохранены настройки (на случай ошибки записи файла)
    if (JSON.stringify(updatedSettings) !== JSON.stringify(retentionManager.getRetentionSettings())) {
         logger.error("[SettingsController] Не удалось сохранить настройки хранения в файл.");
         // Можно вернуть 500 или 200 с предупреждением
         return res.status(500).json({ message: 'Настройки обновлены в памяти, но не удалось сохранить их в файл.' });
    }

    res.status(200).json(updatedSettings);
  } catch (error) {
    // Этот catch сработает, если в retentionManager возникнет неожиданная ошибка
    logger.error(`Ошибка при обновлении настроек хранения: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

module.exports = {
  getRetentionSettings,
  updateRetentionSettings,
};