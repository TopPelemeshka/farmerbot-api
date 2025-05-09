// src/modules/lamp/test_lamp_basic.js
const logger = require('../../utils/logger');

let lampState = {
    is_active: false,
    power: 0
};

const turnOnHandler = async (device, parameters, interfaceInfo) => {
  // --- ДОБАВЛЕНА ВАЛИДАЦИЯ ---
  let power = parameters?.power;
  if (power === undefined || power === null) {
    power = 100; // Значение по умолчанию, если не передано
  } else if (typeof power !== 'number' || isNaN(power) || power < 0 || power > 100) {
    const errorMsg = `Некорректное значение мощности: ${power}. Ожидается число от 0 до 100.`;
    logger.error(`[LAMP_TEST_BASIC] ${errorMsg}`);
    throw new Error(errorMsg); // Выбрасываем ошибку, чтобы commandConsumer ее поймал
  }
  // --- КОНЕЦ ВАЛИДАЦИИ ---

  logger.info(`[LAMP_TEST_BASIC] Лампа ${device.id} включается с мощностью ${power}% через интерфейс ${interfaceInfo.type}.`);
  lampState.is_active = true;
  lampState.power = power;
  return { success: true, state: { ...lampState } };
};

// ... (turnOffHandler и getStatusHandler без изменений) ...
const turnOffHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[LAMP_TEST_BASIC] Лампа ${device.id} выключается через интерфейс ${interfaceInfo.type}.`);
  lampState.is_active = false;
  lampState.power = 0;
  return { success: true, state: { ...lampState } };
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
    logger.info(`[LAMP_TEST_BASIC] Запрос статуса для ${device.id}.`);
    return {
        is_active: lampState.is_active,
        power: lampState.power,
        status: lampState.is_active ? 'On' : 'Off',
        interface_type: interfaceInfo.type,
    };
};

module.exports = {
  description: "Базовый тестовый модуль для лампы. Имитирует включение/выключение с заданной мощностью и получение статуса.",
  dataFields: [
    { name: 'is_active', type: 'boolean', description: 'Состояние лампы (Вкл/Выкл)' },
    { name: 'power', type: 'number', description: 'Текущая мощность лампы', unit: '%' },
    { name: 'status', type: 'string', description: 'Текстовый статус (On/Off)' }
  ],
  commands: {
    turnOn: {
      description: "Включает лампу с заданной мощностью (имитация).",
      parameters: [
        { name: "power", type: "number", description: "Мощность в процентах (0-100)", required: false, default: 100 }
      ],
      handler: turnOnHandler
    },
    turnOff: {
      description: "Выключает лампу (имитация).",
      parameters: [],
      handler: turnOffHandler
    },
    getStatus: {
      description: "Получает смоделированный статус лампы (включена/выключена, мощность).",
      parameters: [],
      handler: getStatusHandler
    }
  }
};