// src/modules/sensor/test_sensor_basic.js
const logger = require('../../utils/logger');

// --- Обработчики команд ---

const getDataHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[SENSOR_TEST_BASIC] Датчик ${device.id} снимает показатели через интерфейс ${interfaceInfo.type}.`);
  // Имитация получения данных
  return {
    temperature: parseFloat((Math.random() * 10 + 20).toFixed(1)), // 20.0 - 30.0
    humidity: parseFloat((Math.random() * 20 + 50).toFixed(1)),    // 50.0 - 70.0
    co2: Math.floor(Math.random() * 200 + 350),                   // 350 - 550 ppm
  };
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
    logger.info(`[SENSOR_TEST_BASIC] Запрос статуса для ${device.id}.`);
    // Имитация статуса
    const isAvailable = Math.random() > 0.1; // 90% шанс, что доступен
    return {
        is_available: isAvailable,
        last_reading_time: isAvailable ? new Date(Date.now() - Math.random() * 60000).toISOString() : null, // Последнее чтение в пределах минуты
        interface_type: interfaceInfo.type,
        status: isAvailable ? 'OK' : 'Error: Not responding'
    };
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Базовый тестовый модуль для сенсора. Имитирует получение данных температуры, влажности и CO2, а также статуса.",

  commands: {
    getData: {
      description: "Получает смоделированные данные с сенсора (температура, влажность, CO2).",
      parameters: [], // Нет параметров
      handler: getDataHandler
    },
    getStatus: {
        description: "Получает смоделированный статус сенсора (доступность, время последнего чтения).",
        parameters: [],
        handler: getStatusHandler
    }
  }
};