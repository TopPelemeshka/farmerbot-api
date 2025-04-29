// src/modules/camera/test_camera_basic.js
const logger = require('../../utils/logger');
const path = require('path');
const fs = require('fs');
const os = require('os');

// --- Обработчики команд ---

const getPhotoHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[CAMERA_TEST_BASIC] Камера ${device.id} (тип интерфейса: ${interfaceInfo.type}) имитирует получение фото.`);

  // Имитация создания временного файла (в реальном модуле путь вернет библиотека)
  const tempDir = path.join(os.tmpdir(), 'farmerbot-test-photos');
   if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  const timestamp = Date.now();
  const filename = `test_cam_${device.id}_${timestamp}.jpg`;
  const tempFilePath = path.join(tempDir, filename);

  // Создаем пустой файл для имитации
  fs.writeFileSync(tempFilePath, ''); // В реальном модуле здесь будет файл от камеры

  const photoInfo = {
    path: tempFilePath, // Путь к временному файлу, который обработает commandConsumer
    filename: filename, // commandConsumer сгенерирует новое имя при сохранении
    size: Math.floor(Math.random() * 1000000) + 500000, // 500KB - 1.5MB
    resolution: interfaceInfo.config?.resolution || '1280x720',
    format: 'JPEG', // Формат, в котором модуль вернул фото
    metadata: { // Дополнительные метаданные от модуля
        simulated: true,
        interface_used: interfaceInfo.type,
        capture_time_ms: Math.random() * 1000 // Время захвата
    }
  };
  logger.info(`[CAMERA_TEST_BASIC] Имитация фото создана: ${tempFilePath}`);
  return photoInfo;
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
    logger.info(`[CAMERA_TEST_BASIC] Запрос статуса для ${device.id}.`);
    // Имитация статуса
    const isAvailable = Math.random() > 0.05; // 95% шанс, что доступна
    return {
        is_available: isAvailable,
        is_connected: isAvailable, // В тесте считаем, что если доступна, то подключена
        status: isAvailable ? 'OK' : 'Error: Camera timeout',
        resolution: interfaceInfo.config?.resolution || '1280x720',
        supported_resolutions: ["640x480", "1280x720", "1920x1080"], // Пример
        interface_type: interfaceInfo.type,
        name: `Test Camera (${interfaceInfo.type})`
    };
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Базовый тестовый модуль для камеры. Имитирует получение фотографии и статуса.",

  commands: {
    getPhoto: {
      description: "Имитирует получение фотографии с камеры.",
      parameters: [],
      handler: getPhotoHandler
    },
    getStatus: {
      description: "Получает смоделированный статус камеры (доступность, разрешение).",
      parameters: [],
      handler: getStatusHandler
    }
  }
};