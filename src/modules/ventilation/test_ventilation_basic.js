// src/modules/ventilation/test_ventilation_basic.js
const logger = require('../../utils/logger');

let ventilationState = { // Состояние для имитации getStatus
    is_active: false,
    power: 0
};

// --- Обработчики команд ---

const turnOnHandler = async (device, parameters, interfaceInfo) => {
  const power = parameters?.power ?? 100;
  logger.info(`[VENTILATION_TEST_BASIC] Вентиляция ${device.id} включается с мощностью ${power}% через интерфейс ${interfaceInfo.type}.`);
  ventilationState.is_active = true;
  ventilationState.power = power;
  return { success: true, state: { ...ventilationState } };
};

const turnOffHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[VENTILATION_TEST_BASIC] Вентиляция ${device.id} выключается через интерфейс ${interfaceInfo.type}.`);
  ventilationState.is_active = false;
  ventilationState.power = 0;
  return { success: true, state: { ...ventilationState } };
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
    logger.info(`[VENTILATION_TEST_BASIC] Запрос статуса для ${device.id}.`);
    // Добавим имитацию оборотов, если есть performance
    let rpm = null;
    if (device.performance && ventilationState.is_active) {
        rpm = Math.round((device.performance * ventilationState.power) / 100);
    }
    return {
        is_active: ventilationState.is_active,
        power: ventilationState.power,
        current_rpm: rpm,
        max_rpm: device.performance || null,
        status: ventilationState.is_active ? 'Active' : 'Inactive',
        interface_type: interfaceInfo.type,
    };
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Базовый тестовый модуль для системы вентиляции. Имитирует включение/выключение с заданной мощностью и получение статуса.",

  commands: {
    turnOn: {
      description: "Включает вентиляцию с заданной мощностью (имитация).",
      parameters: [
        { name: "power", type: "number", description: "Мощность в процентах (0-100)", required: false, default: 100 }
      ],
      handler: turnOnHandler
    },
    turnOff: {
      description: "Выключает вентиляцию (имитация).",
      parameters: [],
      handler: turnOffHandler
    },
    getStatus: {
      description: "Получает смоделированный статус вентиляции (активна ли, мощность, обороты).",
      parameters: [],
      handler: getStatusHandler
    }
  }
};