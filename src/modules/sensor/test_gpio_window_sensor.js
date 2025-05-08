// src/modules/sensor/test_gpio_window_sensor.js
const logger = require('../../utils/logger');

// Состояние для имитации (true = открыто, false = закрыто)
// По умолчанию имитируем закрытое окно
let isOpen = false;

// --- Вспомогательная функция для имитации задержки ---
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// --- Обработчики команд ---

/**
 * Имитирует получение данных с GPIO-датчика открытия окна.
 */
const getDataHandler = async (device, parameters, interfaceInfo) => {
  if (interfaceInfo.type !== 'GPIO') {
    logger.warn(`[GPIO_WINDOW_SENSOR] Устройство ${device.id} ожидает GPIO, но настроено с ${interfaceInfo.type}.`);
    // Продолжим имитацию, но выдадим предупреждение
  }
  const pin = interfaceInfo.config?.gpio_pin;
  const invert = interfaceInfo.config?.invert_logic || false;

  logger.info(`[GPIO_WINDOW_SENSOR] Запрос данных для датчика окна ${device.id} (Пин: ${pin ?? 'N/A'}). Текущее имитируемое состояние: ${isOpen ? 'Открыто' : 'Закрыто'}`);

  // Просто возвращаем текущее имитируемое состояние
  await delay(20); // Маленькая задержка
  return {
    is_open: isOpen // Поле, которое будет использоваться в сценарии
  };
};

/**
 * Имитирует получение статуса GPIO-датчика.
 */
const getStatusHandler = async (device, parameters, interfaceInfo) => {
   if (interfaceInfo.type !== 'GPIO') {
     logger.warn(`[GPIO_WINDOW_SENSOR] Устройство ${device.id} ожидает GPIO, но настроено с ${interfaceInfo.type}.`);
   }
   const pin = interfaceInfo.config?.gpio_pin;
   const invert = interfaceInfo.config?.invert_logic || false;

   logger.info(`[GPIO_WINDOW_SENSOR] Запрос статуса для датчика окна ${device.id} (Пин: ${pin ?? 'N/A'}).`);

   await delay(30);
   const isAvailable = Math.random() > 0.1; // 90% доступен

   // Имитируем состояние пина на основе isOpen и invert_logic
   let pinState = null;
   if (pin !== undefined) {
      pinState = isOpen ? (invert ? 0 : 1) : (invert ? 1 : 0);
   }

   const status = {
     is_available: isAvailable,
     pin_state: pinState, // Состояние пина (1/0/null)
     current_state: isOpen ? 'open' : 'closed', // Состояние окна
     status: isAvailable ? 'OK' : 'Error: No response',
     interface_type: interfaceInfo.type,
     gpio_pin: pin,
     last_check: new Date().toISOString()
   };
   logger.info(`[GPIO_WINDOW_SENSOR] Имитация: статус датчика окна ${device.id} - ${JSON.stringify(status)}`);
   return status;
};

/**
 * ТЕСТОВАЯ КОМАНДА: Установить имитируемое состояние окна
 * Добавлена для упрощения ручного тестирования сценариев.
 */
const setOpenStateHandler = async (device, parameters, interfaceInfo) => {
    const newState = parameters?.open; // Ожидаем параметр "open": true/false
    if (typeof newState !== 'boolean') {
        throw new Error('Параметр "open" должен быть true или false.');
    }
    isOpen = newState;
    logger.warn(`[GPIO_WINDOW_SENSOR] ВНИМАНИЕ: Состояние датчика окна ${device.id} установлено вручную на: ${isOpen ? 'Открыто' : 'Закрыто'}`);
    return { success: true, state_set_to: isOpen };
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "[Пример] Имитация простого GPIO датчика открытия/закрытия окна.",
  dataFields: [
    { name: 'is_open', type: 'boolean', description: 'Состояние окна (Открыто/Закрыто)' },
    { name: 'is_available', type: 'boolean', description: 'Доступность датчика (из getStatus)' },
    { name: 'pin_state', type: 'number', description: 'Состояние GPIO пина (0/1)' },
    { name: 'current_state', type: 'string', description: 'Текстовое состояние (open/closed)' }
  ],
  commands: {
    getData: {
      description: "Получает имитированное состояние окна (открыто/закрыто).",
      parameters: [],
      handler: getDataHandler
    },
    getStatus: {
      description: "Получает имитированный статус доступности датчика окна и состояние пина.",
      parameters: [],
      handler: getStatusHandler
    },
    _setOpenState: { // Тестовая команда остается
        description: "[ТЕСТ] Устанавливает имитируемое состояние датчика окна (true=открыто, false=закрыто).",
        parameters: [
             { name: "open", type: "boolean", description: "Новое состояние окна", required: true }
        ],
        handler: setOpenStateHandler
    }
  }
};