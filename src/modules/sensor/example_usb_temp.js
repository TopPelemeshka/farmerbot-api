// src/modules/sensor/example_usb_temp.js
const logger = require('../../utils/logger');

// --- Вспомогательная функция для имитации задержки ---
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// --- Обработчики команд ---

/**
 * Имитирует получение данных с USB-датчика температуры.
 */
const getDataHandler = async (device, parameters, interfaceInfo) => {
  // Проверяем тип интерфейса (хотя для USB это может быть не так критично)
  if (interfaceInfo.type !== 'USB') {
    logger.warn(`[EXAMPLE_USB_TEMP] Устройство ${device.id} настроено с интерфейсом ${interfaceInfo.type}, но модуль ожидает USB.`);
    // Можно вернуть ошибку или продолжить симуляцию
    // throw new Error('Модуль example_usb_temp ожидает USB интерфейс');
  }

  // Доступ к конфигурации (если нужно)
  const vendorId = interfaceInfo.config?.vendor_id;
  const productId = interfaceInfo.config?.product_id;
  logger.info(`[EXAMPLE_USB_TEMP] Запрос данных для устройства ${device.id} (VID: ${vendorId || 'N/A'}, PID: ${productId || 'N/A'}).`);

  // Имитация чтения данных с устройства
  await delay(150); // Задержка имитирует время ответа устройства
  const simulatedTemperature = parseFloat((Math.random() * 15 + 15).toFixed(1)); // Случайная температура 15.0 - 30.0

  logger.info(`[EXAMPLE_USB_TEMP] Имитация: получена температура ${simulatedTemperature}°C с устройства ${device.id}`);

  // Возвращаем данные в формате, ожидаемом для SensorData
  return {
    temperature: simulatedTemperature
    // Можно добавить другие поля, если датчик их возвращает
    // humidity: parseFloat((Math.random() * 20 + 50).toFixed(1))
  };
};

/**
 * Имитирует получение статуса USB-датчика.
 */
const getStatusHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[EXAMPLE_USB_TEMP] Запрос статуса для устройства ${device.id}.`);

  // Имитация проверки доступности устройства
  await delay(50);
  const isAvailable = Math.random() > 0.1; // 90% шанс, что доступен

  const status = {
    is_available: isAvailable,
    status: isAvailable ? 'Ready' : 'Error: Device not responding',
    interface_type: interfaceInfo.type,
    vendor_id: interfaceInfo.config?.vendor_id || null,
    product_id: interfaceInfo.config?.product_id || null,
    last_check: new Date().toISOString()
  };
  logger.info(`[EXAMPLE_USB_TEMP] Имитация: статус устройства ${device.id} - ${JSON.stringify(status)}`);
  return status;
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "[Пример] Имитация простого USB-датчика температуры.",
  dataFields: [
    { name: 'temperature', type: 'number', description: 'Температура', unit: '°C' },
    { name: 'is_available', type: 'boolean', description: 'Доступность датчика (из getStatus)' },
    { name: 'status', type: 'string', description: 'Текстовый статус (из getStatus)' }
  ],
  commands: {
    getData: {
      description: "Получает имитированные данные температуры с USB-датчика.",
      parameters: [],
      handler: getDataHandler
    },
    getStatus: {
      description: "Получает имитированный статус доступности USB-датчика.",
      parameters: [],
      handler: getStatusHandler
    }
  }
};