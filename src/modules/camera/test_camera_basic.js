// src/modules/camera/test_camera_basic.js
const logger = require('../../utils/logger');
const path = require('path');
const fs = require('fs');
const os = require('os');

// --- Обработчики команд ---

const getPhotoHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[CAMERA_TEST_BASIC] Камера ${device.id} (тип интерфейса: ${interfaceInfo.type}) имитирует получение фото.`);

  const tempDir = path.join(os.tmpdir(), 'farmerbot-test-photos');
   if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  const timestamp = Date.now();
  const filename = `test_cam_${device.id}_${timestamp}.jpg`;
  const tempFilePath = path.join(tempDir, filename);

  // --- ИЗМЕНЕНИЕ: Более надежная проверка и копирование ---
  const sourceTestImagePath = path.join(process.cwd(), 'test', 'photo.test.jpg');

  if (!fs.existsSync(sourceTestImagePath) || fs.statSync(sourceTestImagePath).size === 0) {
      logger.error(`[CAMERA_TEST_BASIC] Исходный тестовый файл ${sourceTestImagePath} не найден или пуст! Убедитесь, что скрипт createTestJpeg.js выполнен.`);
      // Создаем минимальный валидный JPEG как запасной вариант
      const minimalJpeg = Buffer.from([0xFF,0xD8,0xFF,0xE0,0x00,0x10,0x4A,0x46,0x49,0x46,0x00,0x01,0x01,0x01,0x00,0x48,0x00,0x48,0x00,0x00,0xFF,0xDB,0x00,0x43,0x00,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0xC0,0x00,0x0B,0x08,0x00,0x01,0x00,0x01,0x01,0x01,0x11,0x00,0xFF,0xC4,0x00,0x14,0x00,0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0xFF,0xC4,0x00,0x14,0x10,0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0xFF,0xDA,0x00,0x08,0x01,0x01,0x00,0x00,0x3F,0x00,0xD2,0xCF,0x20,0xFF,0xD9]);
      fs.writeFileSync(tempFilePath, minimalJpeg);
      logger.warn(`[CAMERA_TEST_BASIC] Использовано минимальное JPEG изображение вместо ${sourceTestImagePath}.`);
  } else {
      try {
          fs.copyFileSync(sourceTestImagePath, tempFilePath);
          logger.info(`[CAMERA_TEST_BASIC] Скопировано тестовое фото ${sourceTestImagePath} в ${tempFilePath}`);
      } catch (copyError) {
           logger.error(`[CAMERA_TEST_BASIC] Ошибка копирования тестового фото ${sourceTestImagePath}: ${copyError.message}`);
           throw new Error(`Не удалось скопировать тестовое фото: ${copyError.message}`); // Прерываем тест, если копирование не удалось
      }
  }
  // --- КОНЕЦ ИЗМЕНЕНИЯ ---

  const stats = fs.statSync(tempFilePath);
  if (stats.size === 0) {
      logger.error(`[CAMERA_TEST_BASIC] Временный файл ${tempFilePath} оказался пустым после копирования/создания.`);
      throw new Error(`Создан пустой временный файл для фото: ${tempFilePath}`);
  }

  const photoInfo = {
    path: tempFilePath,
    filename: filename,
    size: stats.size,
    resolution: interfaceInfo.config?.resolution || '640x480',
    format: 'JPEG',
    metadata: {
        simulated: true,
        interface_used: interfaceInfo.type,
        capture_time_ms: Math.random() * 100
    }
  };
  logger.info(`[CAMERA_TEST_BASIC] Имитация фото создана: ${tempFilePath}, размер: ${stats.size}`);
  return photoInfo;
};

// ... (getStatusHandler без изменений) ...
const getStatusHandler = async (device, parameters, interfaceInfo) => {
    logger.info(`[CAMERA_TEST_BASIC] Запрос статуса для ${device.id}.`);
    const isAvailable = Math.random() > 0.05;
    return {
        is_available: isAvailable,
        is_connected: isAvailable,
        status: isAvailable ? 'OK' : 'Error: Camera timeout',
        resolution: interfaceInfo.config?.resolution || '640x480',
        supported_resolutions: ["640x480", "1280x720", "1920x1080"],
        interface_type: interfaceInfo.type,
        name: `Test Camera (${interfaceInfo.type})`
    };
};


// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Базовый тестовый модуль для камеры. Имитирует получение фотографии и статуса.",
  dataFields: [
    { name: 'is_available', type: 'boolean', description: 'Доступность камеры (имитация)' },
    { name: 'is_connected', type: 'boolean', description: 'Подключена ли камера (имитация)' },
    { name: 'status', type: 'string', description: 'Текстовый статус камеры (имитация)' }
  ],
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