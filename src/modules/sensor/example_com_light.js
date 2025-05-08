// src/modules/sensor/example_com_light.js
const logger = require('../../utils/logger');

// --- Вспомогательная функция для имитации задержки ---
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// --- Обработчики команд ---

/**
 * Имитирует получение данных с COM-датчика освещенности.
 */
const getDataHandler = async (device, parameters, interfaceInfo) => {
  if (interfaceInfo.type !== 'COM') {
    logger.warn(`[EXAMPLE_COM_LIGHT] Устройство ${device.id} настроено с интерфейсом ${interfaceInfo.type}, но модуль ожидает COM.`);
    // throw new Error('Модуль example_com_light ожидает COM интерфейс');
  }

  // Получаем настройки COM-порта из конфигурации ИНТЕРФЕЙСА устройства
  const portName = interfaceInfo.config?.com_port;
  const baudRate = interfaceInfo.config?.baud_rate || 9600; // Значение по умолчанию

  if (!portName) {
    throw new Error('Не указан COM-порт (com_port) в конфигурации интерфейса устройства.');
  }

  logger.info(`[EXAMPLE_COM_LIGHT] Запрос данных для устройства ${device.id} через COM-порт ${portName} (${baudRate} бод).`);

  // Имитация общения с портом
  logger.info(`[EXAMPLE_COM_LIGHT] Имитация: Отправка команды "READ_LIGHT\\n" в порт ${portName}...`);
  await delay(300); // Задержка имитирует отправку и ожидание ответа
  const simulatedLightLevel = Math.floor(Math.random() * 1024); // Случайное значение 0-1023

  logger.info(`[EXAMPLE_COM_LIGHT] Имитация: Получен ответ "${simulatedLightLevel}" из порта ${portName}`);

  // Возвращаем данные
  return {
    light_intensity: simulatedLightLevel // Люкс или другое значение
  };
};

/**
 * Имитирует получение статуса COM-датчика.
 */
const getStatusHandler = async (device, parameters, interfaceInfo) => {
   if (interfaceInfo.type !== 'COM') {
     logger.warn(`[EXAMPLE_COM_LIGHT] Устройство ${device.id} настроено с интерфейсом ${interfaceInfo.type}, но модуль ожидает COM.`);
   }
   const portName = interfaceInfo.config?.com_port;
   if (!portName) {
     // Если порт не указан, статус определить невозможно
     return { is_available: false, status: 'Error: COM port not configured', interface_type: interfaceInfo.type, port: null };
   }

  logger.info(`[EXAMPLE_COM_LIGHT] Запрос статуса для устройства ${device.id} на COM-порту ${portName}.`);

  // Имитация проверки доступности порта
  await delay(100);
  const isAvailable = Math.random() > 0.15; // 85% шанс, что порт доступен

  const status = {
    is_available: isAvailable,
    status: isAvailable ? 'Connected' : 'Error: No response from device',
    interface_type: interfaceInfo.type,
    port: portName,
    baud_rate: interfaceInfo.config?.baud_rate || 9600,
    last_check: new Date().toISOString()
  };
  logger.info(`[EXAMPLE_COM_LIGHT] Имитация: статус устройства ${device.id} - ${JSON.stringify(status)}`);
  return status;
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "[Пример] Имитация датчика освещенности, подключенного через COM-порт.",
  dataFields: [
    { name: 'light_intensity', type: 'number', description: 'Освещенность', unit: 'lux' }, // Указываем единицу
    { name: 'is_available', type: 'boolean', description: 'Доступность датчика (из getStatus)' },
    { name: 'status', type: 'string', description: 'Текстовый статус (из getStatus)' }
  ],
  commands: {
    getData: {
      description: "Получает имитированные данные освещенности с COM-датчика.",
      parameters: [],
      handler: getDataHandler
    },
    getStatus: {
      description: "Получает имитированный статус доступности COM-датчика.",
      parameters: [],
      handler: getStatusHandler
    }
  }
};