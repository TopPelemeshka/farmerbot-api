// src/modules/sensor/test_sensor_soil.js
const logger = require('../../utils/logger');

// --- Обработчики команд ---

const getDataHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[SENSOR_TEST_SOIL] Датчик почвы ${device.id} снимает показатели через интерфейс ${interfaceInfo.type}.`);
  // Имитация получения данных
  return {
    soil_ph: parseFloat((Math.random() * 1 + 6).toFixed(1)),        // 6.0 - 7.0 pH
    soil_moisture: parseFloat((Math.random() * 30 + 30).toFixed(1)), // 30.0 - 60.0 %
  };
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
    logger.info(`[SENSOR_TEST_SOIL] Запрос статуса для ${device.id}.`);
    // Имитация статуса
    const isAvailable = Math.random() > 0.15; // 85% шанс, что доступен
    return {
        is_available: isAvailable,
        last_reading_time: isAvailable ? new Date(Date.now() - Math.random() * 120000).toISOString() : null, // Последнее чтение в пределах 2 минут
        interface_type: interfaceInfo.type,
        status: isAvailable ? 'OK' : 'Error: Sensor connection failed'
    };
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Тестовый модуль для сенсора почвы. Имитирует получение данных pH и влажности почвы, а также статуса.",
  dataFields: [
    { name: 'soil_ph', type: 'number', description: 'Кислотность почвы (pH)' },
    { name: 'soil_moisture', type: 'number', description: 'Влажность почвы', unit: '%' },
    { name: 'is_available', type: 'boolean', description: 'Доступность датчика (из getStatus)' },
    { name: 'status', type: 'string', description: 'Текстовый статус (из getStatus)' }
  ],
  commands: {
    getData: {
      description: "Получает смоделированные данные с сенсора почвы (pH, влажность).",
      parameters: [],
      handler: getDataHandler
    },
     getStatus: {
        description: "Получает смоделированный статус сенсора почвы (доступность).",
        parameters: [],
        handler: getStatusHandler
    }
  }
};