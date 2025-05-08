// src/modules/irrigation/test_irrigation_basic.js
const logger = require('../../utils/logger');

let isPumpActive = false; // Состояние помпы для имитации getStatus

// --- Обработчики команд ---

const turnOnHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[IRRIGATION_TEST_BASIC] Полив ${device.id} включается через интерфейс ${interfaceInfo.type}.`);
  isPumpActive = true;
  return { success: true, state: { is_active: true } };
};

const turnOffHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[IRRIGATION_TEST_BASIC] Полив ${device.id} выключается через интерфейс ${interfaceInfo.type}.`);
  isPumpActive = false;
  return { success: true, state: { is_active: false } };
};

const waterVolumeHandler = async (device, parameters, interfaceInfo) => {
  const volume = parameters?.volume;
  if (!volume || typeof volume !== 'number' || volume <= 0) {
    throw new Error('Необходим параметр "volume" (положительное число).');
  }

  const performance = device.performance; // мл/мин или л/час? Уточнить единицы! Допустим мл/мин
  if (!performance || performance <= 0) {
    logger.warn(`[IRRIGATION_TEST_BASIC] Неверная производительность для устройства ${device.id}. Используем время по умолчанию.`);
    const timeInMilliseconds = 5000; // 5 секунд по умолчанию
  }

  const timeInMilliseconds = (volume / performance) * 60 * 1000; // Время в мс

  logger.info(`[IRRIGATION_TEST_BASIC] Полив ${device.id} запускается с объёмом ${volume} мл (~${(timeInMilliseconds / 1000).toFixed(1)} сек) через интерфейс ${interfaceInfo.type}.`);

  isPumpActive = true; // Включаем

  // Имитация работы полива
  setTimeout(() => {
    isPumpActive = false; // Выключаем после времени
    logger.info(`[IRRIGATION_TEST_BASIC] Полив ${device.id} (объем ${volume} мл) завершён.`);
  }, timeInMilliseconds);

  return { success: true, message: `Полив ${volume} мл запущен на ${timeInMilliseconds} мс`, state: { is_active: true, watering_volume: volume } };
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
    logger.info(`[IRRIGATION_TEST_BASIC] Запрос статуса для ${device.id}.`);
    return {
        is_active: isPumpActive,
        flow_rate: device.performance || null, // Производительность из настроек
        last_volume: Math.random() > 0.5 ? Math.floor(Math.random()*500) : 0, // Пример последнего объема
        status: isPumpActive ? 'Watering' : 'Idle',
        interface_type: interfaceInfo.type,
    };
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Базовый тестовый модуль для системы полива. Имитирует включение, выключение, полив заданным объемом и получение статуса.",
  dataFields: [
    { name: 'is_active', type: 'boolean', description: 'Состояние насоса (Вкл/Выкл)' },
    { name: 'flow_rate', type: 'number', description: 'Производительность насоса (из настроек)', unit: 'мл/мин' },
    { name: 'last_volume', type: 'number', description: 'Объем последнего полива (имитация)', unit: 'мл' },
    { name: 'watering_volume', type: 'number', description: 'Заданный объем для команды waterVolume', unit: 'мл' }
  ],
  commands: {
    turnOn: {
      description: "Включает систему полива (имитация).",
      parameters: [],
      handler: turnOnHandler
    },
    turnOff: {
      description: "Выключает систему полива (имитация).",
      parameters: [],
      handler: turnOffHandler
    },
    waterVolume: {
      description: "Имитирует полив заданным объемом воды (в мл). Требует указания производительности (performance) для устройства в мл/мин.",
      parameters: [
        { name: "volume", type: "number", description: "Объем воды в миллилитрах", required: true }
      ],
      handler: waterVolumeHandler
    },
     getStatus: {
      description: "Получает смоделированный статус системы полива (активна ли, производительность).",
      parameters: [],
      handler: getStatusHandler
    }
  }
};