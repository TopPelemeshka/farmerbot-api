// src/modules/lamp/test_lamp_basic.js
const logger = require('../../utils/logger');

let lampState = { // Состояние для имитации getStatus
    is_active: false,
    power: 0
};

// --- Обработчики команд ---

const turnOnHandler = async (device, parameters, interfaceInfo) => {
  const power = parameters?.power ?? 100;
  logger.info(`[LAMP_TEST_BASIC] Лампа ${device.id} включается с мощностью ${power}% через интерфейс ${interfaceInfo.type}.`);
  lampState.is_active = true;
  lampState.power = power;
  return { success: true, state: { ...lampState } };
};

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

// --- Экспорт метаданных и обработчиков ---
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