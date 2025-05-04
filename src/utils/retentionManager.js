// src/utils/retentionManager.js

const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const logger = require('./logger');
const { SensorData, OperationHistory, Command, Notification } = require('../models'); // Импорт моделей
const { createNotification } = require('../services/notificationService');

const CONFIG_FILE_PATH = path.join(process.cwd(), 'configs', 'retention.json');

const DEFAULT_RETENTION_SETTINGS = {
  sensorDataRetentionDays: 365,
  historyRetentionDays: 90,
};

/**
 * Загружает настройки хранения данных из файла.
 * Создает файл с дефолтными значениями, если он не существует.
 * @returns {Object} Текущие настройки хранения.
 */
function loadRetentionConfig() {
  try {
    const configDir = path.dirname(CONFIG_FILE_PATH);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
      logger.info(`[RetentionManager] Создана директория для конфигурационных файлов: ${configDir}`);
    }

    if (!fs.existsSync(CONFIG_FILE_PATH)) {
      fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(DEFAULT_RETENTION_SETTINGS, null, 2));
      logger.info(`[RetentionManager] Создан файл настроек хранения данных с дефолтными значениями: ${CONFIG_FILE_PATH}`);
      return { ...DEFAULT_RETENTION_SETTINGS };
    }

    const configJSON = fs.readFileSync(CONFIG_FILE_PATH, 'utf8');
    const loadedConfig = JSON.parse(configJSON);
    const finalConfig = { ...DEFAULT_RETENTION_SETTINGS, ...loadedConfig }; // Объединяем с дефолтными

    // Перезаписываем файл, если структура изменилась (добавились новые дефолтные поля)
    if (JSON.stringify(finalConfig, null, 2) !== JSON.stringify(loadedConfig, null, 2)) {
        saveRetentionConfig(finalConfig);
        logger.info(`[RetentionManager] Файл настроек хранения обновлен.`);
    }

    logger.info(`[RetentionManager] Настройки хранения данных загружены из файла: ${CONFIG_FILE_PATH}`);
    return finalConfig;
  } catch (error) {
    logger.error(`[RetentionManager] Ошибка загрузки настроек хранения: ${error.message}. Используются дефолтные.`);
    return { ...DEFAULT_RETENTION_SETTINGS };
  }
}

// Загружаем настройки при инициализации модуля
let currentRetentionSettings = loadRetentionConfig();

/**
 * Сохраняет настройки хранения данных в файл.
 * @param {Object} settings Новые настройки для сохранения.
 * @returns {boolean} true в случае успеха, false при ошибке.
 */
function saveRetentionConfig(settings) {
  try {
    const configDir = path.dirname(CONFIG_FILE_PATH);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }
    fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(settings, null, 2));
    logger.info(`[RetentionManager] Настройки хранения данных сохранены в файл: ${CONFIG_FILE_PATH}`);
    return true;
  } catch (error) {
    logger.error(`[RetentionManager] Ошибка сохранения настроек хранения: ${error.message}`);
    return false;
  }
}

/**
 * Получает текущие настройки хранения данных.
 * @returns {Object} Текущие настройки.
 */
const getRetentionSettings = () => {
  return { ...currentRetentionSettings };
};

/**
 * Обновляет настройки хранения данных и сохраняет их в файл.
 * @param {Object} newSettings Объект с новыми настройками (могут быть не все поля).
 * @returns {Object} Обновленные настройки.
 */
const updateRetentionSettings = (newSettings) => {
  const updatedSettings = { ...currentRetentionSettings };

  if (newSettings.sensorDataRetentionDays !== undefined) {
    const days = parseInt(newSettings.sensorDataRetentionDays, 10);
    if (!isNaN(days) && days >= -1) {
      updatedSettings.sensorDataRetentionDays = days;
    }
  }
  if (newSettings.historyRetentionDays !== undefined) {
    const days = parseInt(newSettings.historyRetentionDays, 10);
    if (!isNaN(days) && days >= -1) {
      updatedSettings.historyRetentionDays = days;
    }
  }

  if (saveRetentionConfig(updatedSettings)) {
    currentRetentionSettings = updatedSettings; // Обновляем настройки в памяти
    logger.info(`[RetentionManager] Настройки хранения данных обновлены: ${JSON.stringify(currentRetentionSettings)}`);
  } else {
     logger.error("[RetentionManager] Не удалось сохранить обновленные настройки хранения в файл!");
  }

  return { ...currentRetentionSettings };
};

/**
 * Очищает старые данные из таблиц sensor_data, operation_histories и commands
 * на основе текущих настроек хранения.
 * Для очень больших объемов данных в будущем стоит рассмотреть
 * нативное партиционирование таблиц PostgreSQL по диапазону дат.
 * Это позволит удалять старые партиции целиком (DROP TABLE), что намного быстрее,
 * чем DELETE ... WHERE.
 */
const cleanupOldData = async () => {
  logger.info('[RetentionManager] Запуск задачи очистки старых данных...');
  const settings = getRetentionSettings();
  let totalDeletedSensor = 0;
  let totalDeletedHistory = 0;
  let totalDeletedCommands = 0;
  totalDeletedRequestLogs = 0;
  const errors = [];

  // --- Очистка SensorData ---
  if (settings.sensorDataRetentionDays > -1) {
    try {
      const cutoffDateSensor = new Date();
      cutoffDateSensor.setDate(cutoffDateSensor.getDate() - settings.sensorDataRetentionDays);
      logger.info(`[RetentionManager] Очистка SensorData старше ${cutoffDateSensor.toISOString()}...`);

      const result = await SensorData.destroy({
        where: {
          timestamp: {
            [Op.lt]: cutoffDateSensor,
          },
        },
      });
      totalDeletedSensor = result;
      logger.info(`[RetentionManager] Удалено ${totalDeletedSensor} записей из SensorData.`);
    } catch (error) {
      logger.error(`[RetentionManager] Ошибка при очистке SensorData: ${error.message}`);
      errors.push(`Ошибка SensorData: ${error.message}`);
    }
  } else {
    logger.info('[RetentionManager] Хранение SensorData бессрочное, очистка пропущена.');
  }

  // --- Очистка Истории (OperationHistory, RequestLog и Commands) ---
  if (settings.historyRetentionDays > -1) {
    try {
      const cutoffDateHistory = new Date();
      cutoffDateHistory.setDate(cutoffDateHistory.getDate() - settings.historyRetentionDays);
      logger.info(`[RetentionManager] Очистка OperationHistory и Commands старше ${cutoffDateHistory.toISOString()}...`);

      // Очистка OperationHistory (используем timestamp)
      const historyResult = await OperationHistory.destroy({
        where: {
          timestamp: { // Используем timestamp для OperationHistory
            [Op.lt]: cutoffDateHistory,
          },
        },
      });
      totalDeletedHistory = historyResult;
      logger.info(`[RetentionManager] Удалено ${totalDeletedHistory} записей из OperationHistory.`);

      // --- Очистка RequestLog ---
      const RequestLog = require('../models/requestLog'); // Убедитесь, что модель импортирована
      try {
          const requestLogResult = await RequestLog.destroy({
              where: {
                  createdAt: { // Используем createdAt для RequestLog
                      [Op.lt]: cutoffDateHistory,
                  },
              },
          });
          totalDeletedRequestLogs = requestLogResult; // Нужна новая переменная
          logger.info(`[RetentionManager] Удалено ${totalDeletedRequestLogs} записей из RequestLog.`);
      } catch(error) {
           logger.error(`[RetentionManager] Ошибка при очистке RequestLog: ${error.message}`);
           errors.push(`Ошибка RequestLog: ${error.message}`);
      }

      // Очистка Commands (используем createdAt)
      const commandsResult = await Command.destroy({
        where: {
          created_at: { // Используем created_at для Commands
            [Op.lt]: cutoffDateHistory,
          },
        },
      });
      totalDeletedCommands = commandsResult;
      logger.info(`[RetentionManager] Удалено ${totalDeletedCommands} записей из Commands.`);

    } catch (error) {
      logger.error(`[RetentionManager] Ошибка при очистке истории (OperationHistory/Commands): ${error.message}`);
      errors.push(`Ошибка History/Commands: ${error.message}`);
    }
  } else {
    logger.info('[RetentionManager] Хранение истории (OperationHistory/Commands) бессрочное, очистка пропущена.');
  }

  // --- Отправка уведомления ---
  if (errors.length > 0) {
    await createNotification(
      'system', // Или 'storage', по вашему усмотрению
      'error',
      `Ошибка при автоматической очистке старых данных: ${errors.join('; ')}`,
      null // Нет связанной сущности
    );
  } else if (totalDeletedSensor > 0 || totalDeletedHistory > 0 || totalDeletedCommands > 0) {
    await createNotification(
      'system', // Или 'storage'
      'info',
      `Автоматическая очистка данных завершена. Удалено: SensorData(${totalDeletedSensor}), OperationHistory(${totalDeletedHistory}), Commands(${totalDeletedCommands}, RequestLog(${totalDeletedRequestLogs}).`,
      null
    );
  } else {
    logger.info('[RetentionManager] Очистка данных завершена. Удалять нечего.');
  }
};

module.exports = {
  getRetentionSettings,
  updateRetentionSettings,
  cleanupOldData,
};