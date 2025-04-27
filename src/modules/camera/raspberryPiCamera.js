// src/modules/camera/raspberryPiCamera.js

const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const logger = require('../../utils/logger');

/**
 * Получение фото с камеры Raspberry Pi
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 * @returns {Promise<Object>} - Информация о полученном фото
 */
const getPhoto = async (device, interfaceInfo) => {
  return new Promise((resolve, reject) => {
    try {
      // Создаем директорию для фото, если её нет
      const tempDir = '/tmp/farmerbot-photos';
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }

      // Генерируем имя файла для фото
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filename = `raspi_cam_${device.id}_${timestamp}.jpg`;
      const outputPath = path.join(tempDir, filename);

      // Получаем параметры из конфигурации
      const resolution = interfaceInfo.config?.resolution || '1280x720';
      const rotation = interfaceInfo.config?.rotation || 0;
      
      // Формируем команду для raspistill
      const cmd = `raspistill -o "${outputPath}" -t 1000 -w ${resolution.split('x')[0]} -h ${resolution.split('x')[1]} -rot ${rotation} -n`;
      
      logger.info(`[RASPICAM] Выполнение команды: ${cmd}`);
      
      // Выполняем команду
      exec(cmd, (error, stdout, stderr) => {
        if (error) {
          logger.error(`[RASPICAM] Ошибка при выполнении команды: ${error.message}`);
          return reject(new Error(`Ошибка при получении фото: ${error.message}`));
        }
        
        if (stderr) {
          logger.warn(`[RASPICAM] Предупреждение: ${stderr}`);
        }
        
        // Проверяем, что файл создан успешно
        if (!fs.existsSync(outputPath)) {
          logger.error(`[RASPICAM] Файл не был создан: ${outputPath}`);
          return reject(new Error('Файл фото не был создан'));
        }
        
        // Получаем информацию о файле
        const stats = fs.statSync(outputPath);
        
        // Формируем результат
        const photoInfo = {
          path: outputPath,
          filename,
          size: stats.size,
          resolution,
          format: 'JPEG',
          timestamp: new Date().toISOString(),
          rotation
        };
        
        logger.info(`[RASPICAM] Фото успешно получено: ${outputPath}, размер: ${stats.size} байт`);
        resolve(photoInfo);
      });
    } catch (error) {
      logger.error(`[RASPICAM] Ошибка при получении фото: ${error.message}`);
      reject(error);
    }
  });
};

/**
 * Получение статуса камеры Raspberry Pi
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 * @returns {Promise<Object>} - Информация о статусе камеры
 */
const getStatus = async (device, interfaceInfo) => {
  return new Promise((resolve, reject) => {
    try {
      // Проверяем доступность камеры
      exec('vcgencmd get_camera', (error, stdout, stderr) => {
        if (error) {
          logger.error(`[RASPICAM] Ошибка при проверке статуса камеры: ${error.message}`);
          return reject(new Error(`Ошибка при проверке статуса: ${error.message}`));
        }
        
        // Парсим вывод (формат: supported=1 detected=1)
        const supported = stdout.includes('supported=1');
        const detected = stdout.includes('detected=1');
        
        // Формируем результат
        const statusInfo = {
          is_available: supported && detected,
          supported,
          detected,
          interface_type: 'RaspberryPiCamera',
          resolution: interfaceInfo.config?.resolution || '1280x720',
          rotation: interfaceInfo.config?.rotation || 0,
          device_name: 'Raspberry Pi Camera Module',
          checked_at: new Date().toISOString()
        };
        
        logger.info(`[RASPICAM] Статус камеры: ${JSON.stringify(statusInfo)}`);
        resolve(statusInfo);
      });
    } catch (error) {
      logger.error(`[RASPICAM] Ошибка при получении статуса: ${error.message}`);
      reject(error);
    }
  });
};

module.exports = {
  getPhoto,
  getStatus
};