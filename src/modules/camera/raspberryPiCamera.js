// src/modules/camera/raspberryPiCamera.js

const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const logger = require('../../utils/logger');
const os = require('os');

// --- Обработчики команд ---

const getPhotoHandler = async (device, parameters, interfaceInfo) => {
  return new Promise((resolve, reject) => {
    try {
      // Создаем директорию для временных файлов, если её нет
      const tempDir = path.join(os.tmpdir(), 'farmerbot-raspi-photos');
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }

      const timestamp = Date.now();
      const tempFilename = `raspi_temp_${device.id}_${timestamp}.jpg`;
      const tempOutputPath = path.join(tempDir, tempFilename);

      const resolution = interfaceInfo.config?.resolution || '1920x1080'; // Увеличим стандартное
      const rotation = interfaceInfo.config?.rotation || 0;
      const quality = interfaceInfo.config?.quality || 85;
      const timeout = interfaceInfo.config?.capture_timeout || 5000; // мс
      const useLibcamera = interfaceInfo.config?.use_libcamera || false; // Флаг для libcamera

      let cmd;
      if (useLibcamera) {
         const [width, height] = resolution.split('x');
         cmd = `libcamera-still -o "${tempOutputPath}" --width ${width} --height ${height} --rotation ${rotation} -q ${quality} --timeout ${timeout} -n --immediate`;
      } else {
         const [width, height] = resolution.split('x');
         // Добавляем параметры качества и таймаут
         cmd = `raspistill -o "${tempOutputPath}" -w ${width} -h ${height} -rot ${rotation} -q ${quality} -t ${Math.max(timeout, 1000)} -n`; // -t минимум 1000мс для raspistill
      }


      logger.info(`[RASPICAM] Выполнение команды: ${cmd}`);

      exec(cmd, (error, stdout, stderr) => {
        if (error) {
          logger.error(`[RASPICAM] Ошибка при выполнении команды: ${error.message}`);
          logger.error(`[RASPICAM] Stderr: ${stderr}`);
          // Попытка удалить временный файл в случае ошибки
          if (fs.existsSync(tempOutputPath)) fs.unlinkSync(tempOutputPath);
          return reject(new Error(`Ошибка при получении фото: ${error.message || stderr}`));
        }

        if (stderr && !stderr.includes("mmal:")) { // Игнорируем предупреждения mmal
           logger.warn(`[RASPICAM] Stderr: ${stderr}`);
        }

        if (!fs.existsSync(tempOutputPath)) {
          logger.error(`[RASPICAM] Файл не был создан: ${tempOutputPath}`);
          return reject(new Error('Файл фото не был создан'));
        }

        const stats = fs.statSync(tempOutputPath);
        if (stats.size === 0) {
            logger.error(`[RASPICAM] Создан пустой файл: ${tempOutputPath}`);
            fs.unlinkSync(tempOutputPath); // Удаляем пустой файл
            return reject(new Error('Создан пустой файл фото'));
        }

        const photoInfo = {
          path: tempOutputPath, // Путь к временному файлу
          filename: tempFilename,
          size: stats.size,
          resolution,
          format: 'JPEG',
          metadata: {
            rotation: rotation,
            quality: quality,
            capture_timeout: timeout,
            tool_used: useLibcamera ? 'libcamera-still' : 'raspistill'
          }
        };

        logger.info(`[RASPICAM] Фото успешно получено: ${tempOutputPath}, размер: ${stats.size} байт`);
        resolve(photoInfo);
      });
    } catch (error) {
      logger.error(`[RASPICAM] Ошибка при получении фото: ${error.message}`);
      reject(error);
    }
  });
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
  return new Promise((resolve, reject) => {
    try {
      // Проверяем доступность камеры через vcgencmd
      exec('vcgencmd get_camera', (error, stdout, stderr) => {
        let supported = false;
        let detected = false;
        let vcgencmdError = null;

        if (error) {
            logger.warn(`[RASPICAM] Команда vcgencmd get_camera не найдена или вызвала ошибку: ${error.message}. Проверка статуса может быть неточной.`);
            vcgencmdError = error.message;
            // Предполагаем, что камера может быть доступна, если команда не найдена (альтернативные системы)
             supported = true;
             detected = true;
        } else {
             supported = stdout.includes('supported=1');
             detected = stdout.includes('detected=1');
        }

        const statusInfo = {
          is_available: supported && detected,
          supported,
          detected,
          interface_type: 'RaspberryPiCamera',
          resolution: interfaceInfo.config?.resolution || '1920x1080',
          rotation: interfaceInfo.config?.rotation || 0,
          device_name: 'Raspberry Pi Camera Module',
          status: (supported && detected) ? 'OK' : `Error: ${vcgencmdError || 'Camera not detected or supported'}`,
          checked_at: new Date().toISOString()
        };

        logger.info(`[RASPICAM] Статус камеры: ${JSON.stringify(statusInfo)}`);
        resolve(statusInfo);
      });
    } catch (error) {
      logger.error(`[RASPICAM] Ошибка при получении статуса: ${error.message}`);
      resolve({ // Возвращаем статус с ошибкой, не прерываем
          is_available: false,
          status: `Error: ${error.message}`,
          interface_type: 'RaspberryPiCamera'
      });
    }
  });
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Модуль для работы с официальной камерой Raspberry Pi, подключенной через CSI-интерфейс. Использует утилиты raspistill или libcamera-still.",
  dataFields: [
    { name: 'is_available', type: 'boolean', description: 'Доступность камеры (обнаружена и поддерживается)' },
    { name: 'supported', type: 'boolean', description: 'Поддерживается ли камера системой (vcgencmd)' },
    { name: 'detected', type: 'boolean', description: 'Обнаружена ли камера системой (vcgencmd)' },
    { name: 'status', type: 'string', description: 'Текстовый статус камеры' }
  ],
  commands: {
    getPhoto: {
      description: "Получает фотографию с камеры Raspberry Pi с использованием настроек из конфигурации интерфейса.",
      parameters: [], // Параметры берутся из interface_config
      handler: getPhotoHandler
    },
    getStatus: {
      description: "Проверяет доступность и статус камеры Raspberry Pi с помощью vcgencmd.",
      parameters: [],
      handler: getStatusHandler
    }
  }
};