// src/routes/storage.js

const express = require('express');
const router = express.Router();
const { param, body, validationResult } = require('express-validator');
const diskSpaceManager = require('../utils/diskSpaceManager');
const logger = require('../utils/logger');
const authorize = require('../middlewares/authorize');
const fs = require('fs');
const path = require('path');

// Получение информации о состоянии хранилища
router.get('/',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  async (req, res) => {
    try {
      // Получаем статистику о фотографиях и дисковом пространстве
      const stats = await diskSpaceManager.getPhotosStats();
      res.status(200).json(stats);
    } catch (error) {
      logger.error(`Ошибка при получении информации о хранилище: ${error.message}`);
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Получение настроек хранилища
router.get('/settings',
  authorize(['admin', 'management']), // Доступно только для админов и менеджеров
  (req, res) => {
    try {
      const settings = diskSpaceManager.getStorageSettings();
      // Добавим путь к файлу конфигурации для информации
      const configFilePath = path.join(process.cwd(), 'configs', 'storage.json');
      
      res.status(200).json({
        settings,
        config_file: configFilePath,
        file_exists: fs.existsSync(configFilePath)
      });
    } catch (error) {
      logger.error(`Ошибка при получении настроек хранилища: ${error.message}`);
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Обновление настроек хранилища
router.put('/settings',
  authorize(['admin']), // Доступно только для админов
  [
    body('MIN_FREE_SPACE_MB').optional().isInt({ min: 50 }).withMessage('Минимальное свободное место должно быть числом не менее 50 МБ'),
    body('WARNING_THRESHOLD_MB').optional().isInt({ min: 100 }).withMessage('Порог предупреждения должен быть числом не менее 100 МБ'),
    body('CLEANUP_THRESHOLD_PERCENT').optional().isInt({ min: 50, max: 95 }).withMessage('Порог очистки должен быть от 50% до 95%'),
    body('MAX_PHOTO_AGE_DAYS').optional().isInt({ min: 1 }).withMessage('Максимальный возраст фотографий должен быть числом не менее 1 дня'),
    body('CLEANUP_BATCH_SIZE').optional().isInt({ min: 5, max: 1000 }).withMessage('Размер пакета очистки должен быть от 5 до 1000'),
    body('CLEANUP_STRATEGY').optional().isIn(['oldest_first', 'largest_first', 'least_accessed']).withMessage('Неверная стратегия очистки'),
    body('AUTO_CLEANUP_ENABLED').optional().isBoolean().withMessage('Значение должно быть логическим (true/false)')
  ],
  (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const newSettings = req.body;
      // Вызываем обновленную функцию обновления настроек
      const updatedSettings = diskSpaceManager.updateStorageSettings(newSettings);
      
      // Обновляем сообщение, чтобы указать, что настройки сохранены в файл
      res.status(200).json({ 
        message: 'Настройки хранилища обновлены и сохранены в конфигурационный файл',
        settings: updatedSettings,
        config_file: path.join(process.cwd(), 'configs', 'storage.json')
      });
    } catch (error) {
      logger.error(`Ошибка при обновлении настроек хранилища: ${error.message}`);
      res.status(500).json({ 
        message: 'Внутренняя ошибка сервера при обновлении настроек.', 
        error: error.message 
      });
    }
  }
);

// Запуск ручной очистки хранилища
router.post('/cleanup',
  authorize(['admin', 'management']), // Доступно только для админов и менеджеров
  [
    body('targetSpaceMB').optional().isInt({ min: 50 }).withMessage('Целевое свободное место должно быть числом не менее 50 МБ'),
    body('batchSize').optional().isInt({ min: 5, max: 1000 }).withMessage('Размер пакета должен быть от 5 до 1000')
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const options = {};
      if (req.body.targetSpaceMB) {
        options.targetSpaceMB = parseInt(req.body.targetSpaceMB);
      }
      if (req.body.batchSize) {
        options.batchSize = parseInt(req.body.batchSize);
      }

      const result = await diskSpaceManager.cleanupOldPhotos(options);
      res.status(200).json({
        message: 'Очистка выполнена успешно',
        ...result
      });
    } catch (error) {
      logger.error(`Ошибка при выполнении очистки хранилища: ${error.message}`);
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Проверка свободного места
router.get('/check',
    authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
    async (req, res) => {
      try {
        const diskSpace = await diskSpaceManager.getDiskSpace({ forceRefresh: true });
        const settings = diskSpaceManager.getStorageSettings();
        
        // Дополнительная проверка на существование значений перед форматированием
        const freeSpaceValue = diskSpace.freeSpace || 0;
        const totalSpaceValue = diskSpace.totalSpace || 0;
        const usedPercentageValue = diskSpace.usedPercentage || 0;
        
        // Определяем статус места на диске
        let status = 'ok';
        let message = 'Достаточно свободного места';
        
        if (freeSpaceValue < settings.MIN_FREE_SPACE_MB) {
          status = 'critical';
          message = `Критически мало свободного места: ${freeSpaceValue.toFixed(2)} МБ`;
        } else if (freeSpaceValue < settings.WARNING_THRESHOLD_MB) {
          status = 'warning';
          message = `Мало свободного места: ${freeSpaceValue.toFixed(2)} МБ`;
        }
        
        // Определяем, будет ли запущена автоочистка
        const willCleanup = status === 'critical' && settings.AUTO_CLEANUP_ENABLED;
        
        res.status(200).json({
          status,
          message,
          freeSpace: freeSpaceValue.toFixed(2),
          totalSpace: totalSpaceValue.toFixed(2),
          usedPercentage: usedPercentageValue.toFixed(1),
          autoCleanupEnabled: settings.AUTO_CLEANUP_ENABLED,
          willTriggerCleanup: willCleanup
        });
      } catch (error) {
        logger.error(`Ошибка при проверке свободного места: ${error.message}`);
        
        // В случае ошибки возвращаем минимальную информацию
        res.status(500).json({ 
          message: 'Ошибка при проверке свободного места на диске.',
          error: error.message,
          status: 'error'
        });
      }
    }
  );

module.exports = router;