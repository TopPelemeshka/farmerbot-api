// src/utils/photoProcessor.js
const diskSpaceManager = require('./diskSpaceManager');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const logger = require('./logger');

// Константы для размеров изображений
const THUMBNAIL_SIZE = 150;   // 150x150 pixels
const MEDIUM_SIZE = 800;      // 800 pixels по наибольшей стороне

/**
 * Создает структуру директорий для хранения фотографий
 * @param {string} deviceId - ID устройства
 * @returns {Object} - Объект с путями
 */
const createDirectoryStructure = (deviceId) => {
  const baseDir = path.join(process.cwd(), 'uploads', 'photos');
  
  // Создаем папку для устройства, если её нет
  const deviceDir = path.join(baseDir, deviceId.toString());
  if (!fs.existsSync(deviceDir)) {
    fs.mkdirSync(deviceDir, { recursive: true });
  }
  
  // Создаем папку с датой (YYYY-MM-DD)
  const date = new Date();
  const dateStr = date.toISOString().slice(0, 10); // формат YYYY-MM-DD
  const dateDir = path.join(deviceDir, dateStr);
  if (!fs.existsSync(dateDir)) {
    fs.mkdirSync(dateDir, { recursive: true });
  }
  
  // Создаем подпапки для оригиналов и миниатюр
  const originalDir = path.join(dateDir, 'original');
  const thumbDir = path.join(dateDir, 'thumb');
  const mediumDir = path.join(dateDir, 'medium');
  
  if (!fs.existsSync(originalDir)) {
    fs.mkdirSync(originalDir, { recursive: true });
  }
  if (!fs.existsSync(thumbDir)) {
    fs.mkdirSync(thumbDir, { recursive: true });
  }
  if (!fs.existsSync(mediumDir)) {
    fs.mkdirSync(mediumDir, { recursive: true });
  }
  
  return {
    baseDir,
    deviceDir,
    dateDir,
    originalDir,
    thumbDir,
    mediumDir,
    timestamp: Date.now(),
    dateStr
  };
};

/**
 * Генерирует имя файла для фотографии
 * @param {number} timestamp - Временная метка
 * @returns {string} - Уникальное имя файла
 */
const generateFilename = (timestamp) => {
  const uuid = uuidv4().split('-')[0]; // Используем короткий вариант UUID
  return `${timestamp}_${uuid}`;
};

/**
 * Обрабатывает и сохраняет полученное фото и создает миниатюры
 * @param {Buffer|string} inputPhoto - Буфер с изображением или путь к временному файлу
 * @param {string} deviceId - ID устройства
 * @param {Object} metadata - Дополнительные метаданные
 * @returns {Promise<Object>} - Объект с информацией о сохраненных файлах
 */
const processPhoto = async (inputPhoto, deviceId, metadata = {}) => {
  try {
    // Проверяем наличие свободного места перед сохранением
    // Если это буфер, оцениваем его размер в МБ, иначе получаем размер файла
    const estimatedSize = Buffer.isBuffer(inputPhoto) ? 
      inputPhoto.length / (1024 * 1024) : 
      fs.existsSync(inputPhoto) ? 
        fs.statSync(inputPhoto).size / (1024 * 1024) : 
        5; // Примерное значение по умолчанию - 5 МБ
    
    // Оригинал + миниатюры + запас = 3x размер + 20%
    const requiredSpace = estimatedSize * 3 * 1.2;
    
    // Проверяем, достаточно ли места
    const hasSpace = await diskSpaceManager.hasEnoughSpace(requiredSpace);
    if (!hasSpace) {
      throw new Error('Недостаточно свободного места для сохранения фотографии. Очистите диск или настройте автоочистку.');
    }
    
    // Остальной код остается без изменений
    // Создаем структуру директорий
    const dirs = createDirectoryStructure(deviceId);
    const baseFilename = generateFilename(dirs.timestamp);
    
    // Определяем пути для сохранения
    const originalFilename = `${baseFilename}.jpg`;
    const thumbnailFilename = `${baseFilename}_thumb.jpg`;
    const mediumFilename = `${baseFilename}_medium.jpg`;
    
    const originalPath = path.join(dirs.originalDir, originalFilename);
    const thumbnailPath = path.join(dirs.thumbDir, thumbnailFilename);
    const mediumPath = path.join(dirs.mediumDir, mediumFilename);
    
    // Получаем информацию об исходном изображении
    let imageInfo;
    let sharpInstance;
    
    // Создаем экземпляр Sharp из буфера или файла
    if (Buffer.isBuffer(inputPhoto)) {
      sharpInstance = sharp(inputPhoto);
    } else if (typeof inputPhoto === 'string') {
      sharpInstance = sharp(inputPhoto);
    } else {
      throw new Error('Неподдерживаемый тип входных данных');
    }
    
    // Получаем метаданные изображения
    imageInfo = await sharpInstance.metadata();
    
    // Сохраняем оригинал (конвертируем в JPEG для единообразия)
    await sharpInstance
      .clone()
      .jpeg({ quality: 90 })
      .toFile(originalPath);
    
    // Создаем и сохраняем миниатюру
    await sharpInstance
      .clone()
      .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, { fit: 'cover' })
      .jpeg({ quality: 80 })
      .toFile(thumbnailPath);
    
    // Создаем и сохраняем среднее изображение
    await sharpInstance
      .clone()
      .resize(MEDIUM_SIZE, MEDIUM_SIZE, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toFile(mediumPath);
    
    // Получаем размер оригинального файла
    const stats = fs.statSync(originalPath);
    
    // Формируем относительные пути для хранения в БД
    const relativeOriginalPath = path.relative(path.join(process.cwd(), 'uploads'), originalPath);
    const relativeThumbnailPath = path.relative(path.join(process.cwd(), 'uploads'), thumbnailPath);
    const relativeMediumPath = path.relative(path.join(process.cwd(), 'uploads'), mediumPath);
    
    // Формируем результат
    const result = {
      filename: originalFilename,
      path: relativeOriginalPath,
      thumbnail_path: relativeThumbnailPath,
      medium_path: relativeMediumPath,
      size: stats.size,
      resolution: `${imageInfo.width}x${imageInfo.height}`,
      format: 'JPEG',
      device_id: deviceId,
      metadata: {
        ...metadata,
        original_format: imageInfo.format,
        channels: imageInfo.channels,
        space: imageInfo.space,
        created_at: new Date().toISOString()
      },
      timestamp: new Date()
    };
    
    logger.info(`Фото обработано и сохранено: ${originalPath}`);
    
    // После сохранения проверяем оставшееся место
    const { freeSpace, usedPercentage } = await diskSpaceManager.getDiskSpace({ forceRefresh: true });
    const settings = diskSpaceManager.getStorageSettings();
    
    // Если место на исходе, но выше критического порога - выводим предупреждение
    if (freeSpace < settings.WARNING_THRESHOLD_MB && freeSpace > settings.MIN_FREE_SPACE_MB) {
      logger.warn(`Мало свободного места на диске: ${freeSpace.toFixed(2)} МБ (${usedPercentage.toFixed(1)}% занято)`);
    }
    
    return result;
  } catch (error) {
    logger.error(`Ошибка при обработке фотографии: ${error.message}`);
    throw error;
  }
};

/**
 * Удаляет фотографию и все связанные файлы
 * @param {Object} photo - Объект фотографии из БД
 * @returns {Promise<boolean>} - Результат операции
 */
const deletePhoto = async (photo) => {
  try {
    // Полные пути к файлам
    const fullOriginalPath = path.join(process.cwd(), 'uploads', photo.path);
    const fullThumbnailPath = path.join(process.cwd(), 'uploads', photo.thumbnail_path);
    const fullMediumPath = path.join(process.cwd(), 'uploads', photo.medium_path);
    
    // Удаляем файлы, если они существуют
    if (fs.existsSync(fullOriginalPath)) {
      fs.unlinkSync(fullOriginalPath);
    }
    
    if (photo.thumbnail_path && fs.existsSync(fullThumbnailPath)) {
      fs.unlinkSync(fullThumbnailPath);
    }
    
    if (photo.medium_path && fs.existsSync(fullMediumPath)) {
      fs.unlinkSync(fullMediumPath);
    }
    
    logger.info(`Фото удалено: ${fullOriginalPath}`);
    return true;
  } catch (error) {
    logger.error(`Ошибка при удалении фотографии: ${error.message}`);
    throw error;
  }
};

module.exports = {
  processPhoto,
  deletePhoto,
  createDirectoryStructure
};