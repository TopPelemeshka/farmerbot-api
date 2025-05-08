// src/modules/lamp/example_gpio_relay.js
const logger = require('../../utils/logger');

// Состояние реле для имитации
let relayState = false; // false = выключено, true = включено

// --- Вспомогательная функция для имитации задержки ---
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// --- Обработчики команд ---

/**
 * Имитирует включение реле через GPIO.
 */
const turnOnHandler = async (device, parameters, interfaceInfo) => {
  if (interfaceInfo.type !== 'GPIO') {
    throw new Error('Модуль example_gpio_relay ожидает GPIO интерфейс');
  }

  const pin = interfaceInfo.config?.gpio_pin;
  const invertLogic = interfaceInfo.config?.invert_logic || false; // Учитываем инвертированную логику

  if (pin === undefined) {
    throw new Error('Не указан номер пина (gpio_pin) в конфигурации интерфейса.');
  }

  const targetLevel = invertLogic ? 0 : 1; // Уровень для включения

  logger.info(`[EXAMPLE_GPIO_RELAY] Включение реле ${device.id} на GPIO пине ${pin} (уровень ${targetLevel}).`);

  // Имитация установки уровня на GPIO
  logger.info(`[EXAMPLE_GPIO_RELAY] Имитация: Установка GPIO ${pin} -> ${targetLevel}`);
  await delay(50);

  relayState = true;
  logger.info(`[EXAMPLE_GPIO_RELAY] Имитация: Реле ${device.id} включено.`);

  return {
    success: true,
    state: {
      is_active: relayState
    }
  };
};

/**
 * Имитирует выключение реле через GPIO.
 */
const turnOffHandler = async (device, parameters, interfaceInfo) => {
    if (interfaceInfo.type !== 'GPIO') {
        throw new Error('Модуль example_gpio_relay ожидает GPIO интерфейс');
    }
    const pin = interfaceInfo.config?.gpio_pin;
    const invertLogic = interfaceInfo.config?.invert_logic || false;
    if (pin === undefined) {
        throw new Error('Не указан номер пина (gpio_pin) в конфигурации интерфейса.');
    }

    const targetLevel = invertLogic ? 1 : 0; // Уровень для выключения

    logger.info(`[EXAMPLE_GPIO_RELAY] Выключение реле ${device.id} на GPIO пине ${pin} (уровень ${targetLevel}).`);

    // Имитация установки уровня на GPIO
    logger.info(`[EXAMPLE_GPIO_RELAY] Имитация: Установка GPIO ${pin} -> ${targetLevel}`);
    await delay(50);

    relayState = false;
    logger.info(`[EXAMPLE_GPIO_RELAY] Имитация: Реле ${device.id} выключено.`);

    return {
        success: true,
        state: {
            is_active: relayState
        }
    };
};

/**
 * Имитирует получение статуса реле (чтение состояния GPIO).
 */
const getStatusHandler = async (device, parameters, interfaceInfo) => {
    if (interfaceInfo.type !== 'GPIO') {
        throw new Error('Модуль example_gpio_relay ожидает GPIO интерфейс');
    }
    const pin = interfaceInfo.config?.gpio_pin;
    if (pin === undefined) {
        throw new Error('Не указан номер пина (gpio_pin) в конфигурации интерфейса.');
    }

    logger.info(`[EXAMPLE_GPIO_RELAY] Запрос статуса реле ${device.id} на GPIO пине ${pin}.`);

    // Имитация чтения состояния пина
    logger.info(`[EXAMPLE_GPIO_RELAY] Имитация: Чтение состояния GPIO ${pin}...`);
    await delay(30);
    // Возвращаем текущее имитируемое состояние
    const currentPinState = relayState ? (interfaceInfo.config?.invert_logic ? 0 : 1) : (interfaceInfo.config?.invert_logic ? 1 : 0);
    logger.info(`[EXAMPLE_GPIO_RELAY] Имитация: Состояние пина ${pin} = ${currentPinState}, состояние реле = ${relayState}`);

    return {
        is_active: relayState,
        pin_state: currentPinState, // Дополнительно возвращаем имитируемое состояние пина
        interface_type: interfaceInfo.type,
        gpio_pin: pin
    };
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "[Пример] Имитация управления реле через GPIO пин.",
  dataFields: [
    { name: 'is_active', type: 'boolean', description: 'Состояние реле (Вкл/Выкл)' },
    { name: 'pin_state', type: 'number', description: 'Состояние GPIO пина (0/1)' }
  ],
  commands: {
    turnOn: {
      description: "Включает реле (устанавливает пин в HIGH или LOW в зависимости от invert_logic).",
      parameters: [],
      handler: turnOnHandler
    },
    turnOff: {
      description: "Выключает реле (устанавливает пин в LOW или HIGH в зависимости от invert_logic).",
      parameters: [],
      handler: turnOffHandler
    },
    getStatus: {
      description: "Получает имитированный статус реле (вкл/выкл), читая состояние пина.",
      parameters: [],
      handler: getStatusHandler
    }
  }
};