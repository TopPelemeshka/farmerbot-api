// Файл: src/modules/other/chemical_sprayer_v1.js
const logger = require('../../utils/logger');

/**
 * Пример команды: включить распыление химиката
 * @param {Object} device - Объект устройства из БД
 * @param {Object} parameters - Параметры из команды API (например, { duration: 30, chemical_type: 'fungicide' })
 * @param {Object} interfaceInfo - Информация об интерфейсе
 * @returns {Promise<Object>} - Результат выполнения
 */
const startSpraying = async (device, parameters, interfaceInfo) => {
  const duration = parameters.duration || 10; // Длительность в секундах (по умолчанию 10)
  const chemicalType = parameters.chemical_type || 'default';

  const gpioPin = interfaceInfo.config?.gpio_pin; // Получаем пин из конфига
  if (gpioPin === undefined) {
    throw new Error('Номер GPIO пина не указан в конфигурации интерфейса (gpio_pin)');
  }

  logger.info(`[SPRAYER_V1] Запуск распыления для ${device.id} на ${duration} секунд. Тип: ${chemicalType}. Интерфейс: ${interfaceInfo.type}`);

  // --- Здесь логика взаимодействия с железом ---
  // Например, отправить команду через GPIO, COM или WiFi
  console.log(`[SPRAYER_V1] >>> Управление пином ${gpioPin}. Команда: SPRAY_START, DURATION=${duration}, TYPE=${chemicalType}`);
  await new Promise(resolve => setTimeout(resolve, 100)); // Имитация отправки команды
  // ---

  // Имитируем асинхронное выполнение и возвращаем результат
  await new Promise(resolve => setTimeout(resolve, duration * 1000));

  logger.info(`[SPRAYER_V1] Распыление для ${device.id} завершено.`);

  return {
    success: true,
    message: `Распыление ${chemicalType} завершено за ${duration} секунд.`,
    endTime: new Date().toISOString()
  };
};

/**
 * Пример команды: получить статус распылителя
 * @param {Object} device - Объект устройства из БД
 * @param {Object} parameters - Параметры из команды API (могут быть пустыми)
 * @param {Object} interfaceInfo - Информация об интерфейсе
 * @returns {Promise<Object>} - Статус устройства
 */
const getSprayerStatus = async (device, parameters, interfaceInfo) => {
  const gpioPin = interfaceInfo.config?.gpio_pin; // Получаем пин из конфига
  if (gpioPin === undefined) {
      throw new Error('Номер GPIO пина не указан в конфигурации интерфейса (gpio_pin)');
  }

  logger.info(`[SPRAYER_V1] Запрос статуса для ${device.id}. Интерфейс: ${interfaceInfo.type}`);

  // --- Здесь логика взаимодействия с железом для получения статуса ---
  // Например, прочитать состояние пина или запросить данные по COM/WiFi
  console.log(`[SPRAYER_V1] >>> Чтение статуса с пина ${gpioPin}. Команда: GET_STATUS`);
  await new Promise(resolve => setTimeout(resolve, 50)); // Имитация запроса
  const isSpraying = Math.random() > 0.8; // Имитация случайного статуса
  const remainingChemical = Math.floor(Math.random() * 100); // Имитация остатка
  // ---

  const status = {
    is_spraying: isSpraying,
    chemical_level_percent: remainingChemical,
    last_check: new Date().toISOString()
  };

  logger.info(`[SPRAYER_V1] Статус ${device.id}: ${JSON.stringify(status)}`);
  return status;
};

// Экспортируем функции, которые будут доступны как команды через API
module.exports = {
  startSpraying,
  getSprayerStatus,
  // Можно добавить другие команды: stopSpraying, setPressure, calibrate и т.д.
};