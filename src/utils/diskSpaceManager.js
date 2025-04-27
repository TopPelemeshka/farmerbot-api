// src/utils/diskSpaceManager.js

const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const exec = promisify(require('child_process').exec);
const logger = require('./logger');
const { Photo } = require('../models');
const { Op, sequelize } = require('sequelize');
const photoProcessor = require('./photoProcessor');
const checkDiskSpace = require('check-disk-space').default;

// Путь к конфигурационному файлу
const CONFIG_FILE_PATH = path.join(process.cwd(), 'configs', 'storage.json');

// Значения по умолчанию
const DEFAULT_VALUES = {
  // Путь к директории с фотографиями
  PHOTOS_DIR: path.join(process.cwd(), 'uploads', 'photos'),
  // Минимальное свободное место (в МБ) для записи новых фотографий
  MIN_FREE_SPACE_MB: process.env.PHOTOS_MIN_FREE_SPACE_MB || 500,
  // Порог для предупреждения о низком свободном месте (в МБ)
  WARNING_THRESHOLD_MB: process.env.PHOTOS_WARNING_THRESHOLD_MB || 1000,
  // Процент занятого места, при котором начинается автоочистка (0-100)
  CLEANUP_THRESHOLD_PERCENT: process.env.PHOTOS_CLEANUP_THRESHOLD_PERCENT || 90,
  // Максимальный возраст фотографий для хранения (в днях)
  MAX_PHOTO_AGE_DAYS: process.env.PHOTOS_MAX_AGE_DAYS || 30,
  // Количество фотографий, удаляемых за один цикл очистки
  CLEANUP_BATCH_SIZE: process.env.PHOTOS_CLEANUP_BATCH_SIZE || 50,
  // Стратегия очистки: 'oldest_first', 'largest_first', 'least_accessed'
  CLEANUP_STRATEGY: process.env.PHOTOS_CLEANUP_STRATEGY || 'oldest_first',
  // Включить/выключить автоочистку
  AUTO_CLEANUP_ENABLED: process.env.PHOTOS_AUTO_CLEANUP_ENABLED !== 'false'
};



/**
 * Загружает настройки хранилища из JSON-файла
 * @returns {Object} Настройки хранилища
 */
function loadConfigFromFile() {
  try {
    // Проверяем существование директории configs
    const configDir = path.dirname(CONFIG_FILE_PATH);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
      logger.info(`Создана директория для конфигурационных файлов: ${configDir}`);
    }

    // Проверяем существование файла конфигурации
    if (!fs.existsSync(CONFIG_FILE_PATH)) {
      // Если файл не существует, создаем его с настройками по умолчанию
      fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(DEFAULT_VALUES, null, 2));
      logger.info(`Создан конфигурационный файл с настройками по умолчанию: ${CONFIG_FILE_PATH}`);
      return { ...DEFAULT_VALUES };
    }

    // Читаем и парсим JSON-файл
    const configJSON = fs.readFileSync(CONFIG_FILE_PATH, 'utf8');
    const config = JSON.parse(configJSON);
    
    logger.info(`Настройки хранилища успешно загружены из файла: ${CONFIG_FILE_PATH}`);
    
    // Объединяем загруженные настройки с настройками по умолчанию для недостающих параметров
    const mergedConfig = { ...DEFAULT_VALUES, ...config };
    
    // Проверяем, нужно ли обновить файл (если добавились новые параметры)
    if (Object.keys(mergedConfig).length !== Object.keys(config).length) {
      fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(mergedConfig, null, 2));
      logger.info(`Конфигурационный файл был обновлен с новыми параметрами: ${CONFIG_FILE_PATH}`);
    }
    
    return mergedConfig;
  } catch (error) {
    logger.error(`Ошибка при загрузке настроек хранилища из файла: ${error.message}`);
    logger.warn('Используются настройки по умолчанию');
    return { ...DEFAULT_VALUES };
  }
}

/**
 * Сохраняет настройки хранилища в JSON-файл
 * @param {Object} config - Настройки хранилища
 * @returns {boolean} - Результат сохранения
 */
function saveConfigToFile(config) {
  try {
    // Проверяем существование директории configs
    const configDir = path.dirname(CONFIG_FILE_PATH);
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }
    
    // Сохраняем настройки в JSON-файл с форматированием
    fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(config, null, 2));
    logger.info(`Настройки хранилища успешно сохранены в файл: ${CONFIG_FILE_PATH}`);
    return true;
  } catch (error) {
    logger.error(`Ошибка при сохранении настроек хранилища в файл: ${error.message}`);
    return false;
  }
}

// Загружаем настройки из файла при инициализации модуля
const DEFAULT_CONFIG = loadConfigFromFile();

// Кэш для хранения последнего известного состояния диска
let diskSpaceCache = {
  lastCheck: 0,
  freeSpace: null,
  totalSpace: null,
  usedPercentage: null,
  cacheValidityTime: 60000 // 1 минута
};

/**
 * Получение информации о свободном месте на диске с использованием check-disk-space
 * @param {Object} options - Опции
 * @param {boolean} options.forceRefresh - Принудительное обновление кэша
 * @returns {Promise<Object>} - Информация о свободном месте (в МБ)
 */
async function getDiskSpace({ forceRefresh = false } = {}) {
  logger.debug(`Вызов getDiskSpace, forceRefresh: ${forceRefresh}`); // Используем debug уровень
  try {
    const now = Date.now();
    // Проверяем, актуален ли кэш
    if (!forceRefresh &&
        diskSpaceCache.lastCheck > 0 &&
        (now - diskSpaceCache.lastCheck) < diskSpaceCache.cacheValidityTime &&
        diskSpaceCache.freeSpace !== null) { // Добавлена проверка на null
      logger.debug('Возвращаем данные из кэша');
      return {
        freeSpace: diskSpaceCache.freeSpace,
        totalSpace: diskSpaceCache.totalSpace,
        usedPercentage: diskSpaceCache.usedPercentage,
        fromCache: true
      };
    }

    const photosDir = DEFAULT_CONFIG.PHOTOS_DIR;
    const absolutePhotosDir = path.resolve(process.cwd(), photosDir);
    logger.debug(`Проверка дискового пространства для директории: ${absolutePhotosDir}`);

    // Если директория не существует, создаем её
    if (!fs.existsSync(absolutePhotosDir)) {
        fs.mkdirSync(absolutePhotosDir, { recursive: true });
        logger.info(`Создана директория для фотографий: ${absolutePhotosDir}`);
    }

    // --- Начало изменений ---
    // Используем check-disk-space для получения информации о диске
    const diskUsage = await checkDiskSpace(absolutePhotosDir);
    logger.debug(`Результат checkDiskSpace: ${JSON.stringify(diskUsage)}`);

    // Переводим байты в мегабайты
    const freeSpaceMB = diskUsage.free / (1024 * 1024);
    const totalSpaceMB = diskUsage.size / (1024 * 1024);
    const usedSpaceMB = totalSpaceMB - freeSpaceMB;
    const usedPercentage = totalSpaceMB > 0 ? (usedSpaceMB / totalSpaceMB) * 100 : 0;
    // --- Конец изменений ---

    // Обновляем кэш
    diskSpaceCache = {
      lastCheck: now,
      // --- Используем рассчитанные значения ---
      freeSpace: Math.max(0, freeSpaceMB || 0),
      totalSpace: Math.max(0, totalSpaceMB || 0),
      usedPercentage: Math.min(100, Math.max(0, usedPercentage || 0)),
      // --- ---
      cacheValidityTime: diskSpaceCache.cacheValidityTime
    };

    logger.debug(`Обновленный кэш: ${JSON.stringify(diskSpaceCache)}`);

    return {
      freeSpace: diskSpaceCache.freeSpace,
      totalSpace: diskSpaceCache.totalSpace,
      usedPercentage: diskSpaceCache.usedPercentage,
      fromCache: false
    };
  } catch (error) {
    logger.error(`Ошибка в getDiskSpace: ${error.message}`, { stack: error.stack }); // Логируем стек ошибки

    // В случае ошибки возвращаем индикаторы ошибки, а не тестовые данные
    return {
      freeSpace: null, // Или 0, или -1 в зависимости от того, как хотите обрабатывать ошибку
      totalSpace: null,
      usedPercentage: null,
      fromCache: false,
      error: `Ошибка получения данных о диске: ${error.message}`
    };
  }
}

/**
 * Проверка, достаточно ли свободного места для сохранения файла заданного размера
 * @param {number} requiredSpaceMB - Требуемое место в МБ
 * @returns {Promise<boolean>} - true, если места достаточно
 */
async function hasEnoughSpace(requiredSpaceMB = 0) {
  const { freeSpace, usedPercentage } = await getDiskSpace();
  
  // Проверяем условия нехватки места
  const isSpaceLow = freeSpace < DEFAULT_CONFIG.MIN_FREE_SPACE_MB;
  const isSpacePercentHigh = usedPercentage > DEFAULT_CONFIG.CLEANUP_THRESHOLD_PERCENT;
  
  // Если места недостаточно и включена автоочистка, пытаемся освободить место
  if ((isSpaceLow || isSpacePercentHigh) && DEFAULT_CONFIG.AUTO_CLEANUP_ENABLED) {
    // Логируем предупреждение
    logger.warn(`Обнаружено мало свободного места: ${freeSpace.toFixed(2)} МБ (${usedPercentage.toFixed(1)}%). Запуск автоочистки...`);
    
    // Пытаемся освободить место
    await cleanupOldPhotos();
    
    // Повторно проверяем свободное место после очистки
    const updatedSpace = await getDiskSpace({ forceRefresh: true });
    return updatedSpace.freeSpace >= Math.max(requiredSpaceMB, DEFAULT_CONFIG.MIN_FREE_SPACE_MB);
  }
  
  // Проверяем, достаточно ли места для запрошенного файла
  return freeSpace >= Math.max(requiredSpaceMB, DEFAULT_CONFIG.MIN_FREE_SPACE_MB);
}

/**
 * Безопасная версия функции очистки без использования photoProcessor
 */
async function cleanupOldPhotos({ 
  targetSpaceMB = DEFAULT_CONFIG.MIN_FREE_SPACE_MB * 2, 
  batchSize = DEFAULT_CONFIG.CLEANUP_BATCH_SIZE 
} = {}) {
  try {
    logger.info(`Запуск очистки старых фотографий. Целевое свободное место: ${targetSpaceMB} МБ`);
    
    // Начальные метрики перед очисткой
    const startSpace = await getDiskSpace({ forceRefresh: true });
    
    if (startSpace.freeSpace >= targetSpaceMB) {
      logger.info(`Достаточно свободного места (${startSpace.freeSpace.toFixed(2)} МБ). Очистка не требуется.`);
      return {
        success: true,
        photosDeleted: 0,
        spaceBefore: startSpace.freeSpace,
        spaceAfter: startSpace.freeSpace,
        spaceFreed: 0
      };
    }
    
    // Определяем запрос для выбора фотографий на основе стратегии очистки
    let findOptions = { 
      limit: batchSize 
    };
    
    switch (DEFAULT_CONFIG.CLEANUP_STRATEGY) {
      case 'oldest_first':
        findOptions.order = [['timestamp', 'ASC']]; // От старых к новым
        break;
      case 'largest_first':
        findOptions.order = [['size', 'DESC']]; // От больших к маленьким
        break;
      default:
        findOptions.order = [['timestamp', 'ASC']];
    }
    
    // Если указан максимальный возраст фотографий, учитываем его
    if (DEFAULT_CONFIG.MAX_PHOTO_AGE_DAYS > 0) {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - DEFAULT_CONFIG.MAX_PHOTO_AGE_DAYS);
      
      findOptions.where = {
        timestamp: {
          [Op.lt]: cutoffDate
        }
      };
    }
    
    // Получаем фотографии для удаления
    const photosToDelete = await Photo.findAll(findOptions);
    
    if (photosToDelete.length === 0) {
      logger.warn(`Нет фотографий для удаления. Рассмотрите изменение настроек очистки.`);
      return {
        success: false,
        photosDeleted: 0,
        spaceBefore: startSpace.freeSpace,
        spaceAfter: startSpace.freeSpace,
        spaceFreed: 0,
        message: 'Нет фотографий для удаления'
      };
    }
    
    logger.info(`Найдено ${photosToDelete.length} фотографий для удаления`);
    
    // Удаляем фотографии (УПРОЩЕННЫЙ ВАРИАНТ - только из БД)
    let deletedCount = 0;
    let totalSizeFreed = 0;
    
    for (const photo of photosToDelete) {
      try {
        // Удаляем файлы фото, если они существуют
        const fullPaths = [
          path.join(process.cwd(), 'uploads', photo.path),
          path.join(process.cwd(), 'uploads', photo.thumbnail_path || ''),
          path.join(process.cwd(), 'uploads', photo.medium_path || '')
        ];
        
        for (const filePath of fullPaths) {
          try {
            if (filePath && fs.existsSync(filePath)) {
              fs.unlinkSync(filePath);
            }
          } catch (fileErr) {
            logger.warn(`Не удалось удалить файл ${filePath}: ${fileErr.message}`);
          }
        }
        
        // Удаляем запись из базы данных
        await photo.destroy();
        
        totalSizeFreed += photo.size;
        deletedCount++;
        
        logger.debug(`Удалена фотография: ${photo.id}, размер: ${(photo.size / (1024 * 1024)).toFixed(2)} МБ`);
      } catch (err) {
        logger.error(`Ошибка при удалении фотографии ${photo.id}: ${err.message}`);
      }
    }
    
    // Проверяем результат после очистки
    const endSpace = await getDiskSpace({ forceRefresh: true });
    const spaceFreed = endSpace.freeSpace - startSpace.freeSpace;
    
    logger.info(`Очистка завершена. Удалено фотографий: ${deletedCount}, освобождено: ${spaceFreed.toFixed(2)} МБ`);
    
    return {
      success: true,
      photosDeleted: deletedCount,
      spaceBefore: startSpace.freeSpace,
      spaceAfter: endSpace.freeSpace,
      spaceFreed,
      sizeFreedAccordingToDb: totalSizeFreed / (1024 * 1024) // Переводим байты в МБ
    };
  } catch (error) {
    logger.error(`Ошибка при очистке старых фотографий: ${error.message}`);
    throw error;
  }
}

/**
 * Получение текущих настроек хранения фотографий
 * @returns {Object} - Настройки хранения
 */
function getStorageSettings() {
  return { ...DEFAULT_CONFIG };
}

/**
 * Обновление настроек хранения фотографий
 * @param {Object} newSettings - Новые настройки
 * @returns {Object} - Обновленные настройки
 */
function updateStorageSettings(newSettings) {
  // Создаем копию текущих настроек
  const updatedConfig = { ...DEFAULT_CONFIG };
  
  // Проверяем и преобразуем числовые значения
  if (newSettings.MIN_FREE_SPACE_MB !== undefined) {
    updatedConfig.MIN_FREE_SPACE_MB = parseInt(newSettings.MIN_FREE_SPACE_MB);
  }
  
  if (newSettings.WARNING_THRESHOLD_MB !== undefined) {
    updatedConfig.WARNING_THRESHOLD_MB = parseInt(newSettings.WARNING_THRESHOLD_MB);
  }
  
  if (newSettings.CLEANUP_THRESHOLD_PERCENT !== undefined) {
    updatedConfig.CLEANUP_THRESHOLD_PERCENT = parseInt(newSettings.CLEANUP_THRESHOLD_PERCENT);
  }
  
  if (newSettings.MAX_PHOTO_AGE_DAYS !== undefined) {
    updatedConfig.MAX_PHOTO_AGE_DAYS = parseInt(newSettings.MAX_PHOTO_AGE_DAYS);
  }
  
  if (newSettings.CLEANUP_BATCH_SIZE !== undefined) {
    updatedConfig.CLEANUP_BATCH_SIZE = parseInt(newSettings.CLEANUP_BATCH_SIZE);
  }
  
  if (newSettings.CLEANUP_STRATEGY !== undefined) {
    const validStrategies = ['oldest_first', 'largest_first', 'least_accessed'];
    if (validStrategies.includes(newSettings.CLEANUP_STRATEGY)) {
      updatedConfig.CLEANUP_STRATEGY = newSettings.CLEANUP_STRATEGY;
    }
  }
  
  if (newSettings.AUTO_CLEANUP_ENABLED !== undefined) {
    updatedConfig.AUTO_CLEANUP_ENABLED = newSettings.AUTO_CLEANUP_ENABLED === true || 
                                         newSettings.AUTO_CLEANUP_ENABLED === 'true';
  }
  
  // Сохраняем обновленные настройки в файл
  const saved = saveConfigToFile(updatedConfig);
  
  if (saved) {
    // Обновляем глобальную переменную с настройками
    Object.assign(DEFAULT_CONFIG, updatedConfig);
    
    // Сбрасываем кэш, чтобы использовать новые настройки
    diskSpaceCache.lastCheck = 0;
    
    logger.info(`Настройки хранения фотографий обновлены: ${JSON.stringify(DEFAULT_CONFIG)}`);
  } else {
    logger.warn("Настройки обновлены только в памяти, но не были сохранены в файл");
  }
  
  return { ...DEFAULT_CONFIG };
}

/**
 * Оптимизированная версия функции получения статистики
 */
async function getPhotosStats() {
  try {
    // Общее количество фотографий
    const totalCount = await Photo.count();
    logger.debug(`Найдено фотографий в БД: ${totalCount}`);

    let totalSizeMB = 0; // Используем число для расчетов
    let avgSizeMB = 0;   // Используем число
    let oldestPhoto = null;
    let newestPhoto = null;

    // Получаем статистику через Sequelize методы
    try {
      // Сумма размеров
      const totalSize = await Photo.sum('size'); // Возвращает число или null
      logger.debug(`Общий размер фото из БД (байт): ${totalSize}`);
      if (totalSize) {
        totalSizeMB = totalSize / (1024 * 1024); // Расчет в МБ
      }

      // Средний размер
      if (totalCount > 0 && totalSize) {
        avgSizeMB = totalSizeMB / totalCount; // Расчет в МБ
      }

      // Самое старое фото
      const oldest = await Photo.findOne({
        attributes: ['timestamp'],
        order: [['timestamp', 'ASC']]
      });
      if (oldest) {
        oldestPhoto = oldest.timestamp;
        logger.debug(`Самое старое фото: ${oldestPhoto}`);
      }

      // Самое новое фото
      const newest = await Photo.findOne({
        attributes: ['timestamp'],
        order: [['timestamp', 'DESC']]
      });
      if (newest) {
        newestPhoto = newest.timestamp;
        logger.debug(`Самое новое фото: ${newestPhoto}`);
      }
    } catch (dbErr) {
      logger.error(`Ошибка при получении статистики фото через Sequelize: ${dbErr.message}`);
      // Продолжаем с нулевыми значениями, но логируем ошибку
    }

    // Реальная статистика по дисковому пространству
    const diskSpace = await getDiskSpace({ forceRefresh: true });
    logger.debug(`Получена информация о диске: ${JSON.stringify(diskSpace)}`);

    // Проверяем, не вернул ли getDiskSpace ошибку
    if (diskSpace.error) {
        logger.error(`Ошибка при получении данных о диске в getPhotosStats: ${diskSpace.error}`);
        // Можно вернуть ошибку или значения по умолчанию для диска
         return {
            totalCount,
            totalSizeMB: totalSizeMB.toFixed(2), // Форматируем перед возвратом
            avgSizeMB: avgSizeMB.toFixed(2),     // Форматируем перед возвратом
            oldestPhoto,
            newestPhoto,
            diskSpace: { // Возвращаем null или сообщение об ошибке
                error: diskSpace.error,
                freeSpaceMB: null,
                totalSpaceMB: null,
                usedPercentage: null
            },
            settings: getStorageSettings()
        };
    }

    return {
      totalCount,
      totalSizeMB: totalSizeMB.toFixed(2), // Форматируем перед возвратом
      avgSizeMB: avgSizeMB.toFixed(2),     // Форматируем перед возвратом
      oldestPhoto,
      newestPhoto,
      diskSpace: {
        freeSpaceMB: diskSpace.freeSpace !== null ? diskSpace.freeSpace.toFixed(2) : null,
        totalSpaceMB: diskSpace.totalSpace !== null ? diskSpace.totalSpace.toFixed(2) : null,
        usedPercentage: diskSpace.usedPercentage !== null ? diskSpace.usedPercentage.toFixed(1) : null
      },
      settings: getStorageSettings()
    };
  } catch (error) {
    logger.error(`Ошибка при получении статистики фотографий: ${error.message}`, { stack: error.stack });

    // Возвращаем минимальные данные в случае любой ошибки
    return {
      totalCount: 0,
      totalSizeMB: "0.00",
      avgSizeMB: "0.00",
      oldestPhoto: null,
      newestPhoto: null,
      diskSpace: {
        freeSpaceMB: null,
        totalSpaceMB: null,
        usedPercentage: null,
        error: "Ошибка при получении статистики"
      },
      settings: getStorageSettings(),
      error: error.message
    };
  }
}

// Инициализация - проверяем пространство при запуске модуля
getDiskSpace()
  .then(({ freeSpace, totalSpace, usedPercentage }) => {
    logger.info(`Система хранения фотографий инициализирована. Свободно: ${freeSpace.toFixed(2)} МБ из ${totalSpace.toFixed(2)} МБ (${usedPercentage.toFixed(1)}% занято)`);
    
    // Если использовано больше WARNING_THRESHOLD_PERCENT, выводим предупреждение
    if (usedPercentage > DEFAULT_CONFIG.CLEANUP_THRESHOLD_PERCENT) {
      logger.warn(`Внимание! Использовано ${usedPercentage.toFixed(1)}% дискового пространства. Рекомендуется очистка.`);
    }
  })
  .catch(error => {
    logger.error(`Ошибка при инициализации системы хранения фотографий: ${error.message}`);
  });

module.exports = {
  getDiskSpace,
  hasEnoughSpace,
  cleanupOldPhotos,
  getStorageSettings,
  updateStorageSettings,
  getPhotosStats
};