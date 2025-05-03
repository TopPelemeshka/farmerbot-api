// src/routes/keys.js

const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const ApiKey = require('../models/apiKey');
const authorize = require('../middlewares/authorize');
const logger = require('../utils/logger'); // Добавим логгер

// Middleware для обработки ошибок валидации
const handleValidationErrors = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    next();
};

// Получение списка всех ключей (только админ)
router.get('/keys',
  authorize(['admin']),
  async (req, res) => {
    try {
      // Включаем поле is_enabled в ответ
      const allKeys = await ApiKey.findAll({ attributes: ['key', 'description', 'role', 'is_enabled'] });
      res.status(200).json(allKeys);
    } catch (error) {
      logger.error(`Ошибка при получении списка ключей: ${error.message}`);
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Создание ключа (только админ)
router.post('/keys',
  authorize(['admin']),
  [ // Добавляем валидацию
    body('key').isString().notEmpty().withMessage('Поле key обязательно.'),
    body('role').isIn(['read_only', 'management', 'admin']).withMessage('Некорректная роль.'),
    body('description').optional().isString(),
    body('is_enabled').optional().isBoolean().withMessage('Поле is_enabled должно быть true или false.') // Валидация нового поля
  ],
  handleValidationErrors,
  async (req, res) => {
    const { key, description, role, is_enabled } = req.body; // Достаем is_enabled

    try {
      const [apiKeyInstance, created] = await ApiKey.findOrCreate({
        where: { key },
        defaults: {
            description,
            role,
            is_enabled: is_enabled !== undefined ? is_enabled : true // Используем значение из запроса или true по умолчанию
        },
      });

      if (!created) {
        logger.warn(`Попытка создать существующий ключ: ${key.substring(0, 4)}...`); // Логируем часть ключа
        return res.status(409).json({ message: 'Такой ключ уже существует.' });
      }

      logger.info(`Создан новый API-ключ (Начало: ${key.substring(0, 4)}...), Роль: ${role}, Включен: ${apiKeyInstance.is_enabled}`); // Логируем часть ключа
      // Возвращаем созданный объект ключа
      res.status(201).json({ message: 'Ключ создан.', apiKey: apiKeyInstance });
    } catch (error) {
      logger.error(`Ошибка при создании ключа (Начало: ${key.substring(0, 4)}...): ${error.message}`); // Логируем часть ключа
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Изменение роли ключа (только админ)
router.patch('/keys/:key',
  authorize(['admin']),
  [ // Валидация
    param('key').isString().notEmpty().withMessage('Не указан ключ в URL.'),
    body('role').isIn(['read_only', 'management', 'admin']).withMessage('Некорректная роль.')
  ],
  handleValidationErrors,
  async (req, res) => {
    const { key } = req.params;
    const { role } = req.body;

    try {
      const apiKeyInstance = await ApiKey.findByPk(key);
      if (!apiKeyInstance) {
        logger.warn(`Попытка изменить роль несуществующего ключа: ${key.substring(0, 4)}...`); // Логируем часть ключа
        return res.status(404).json({ message: 'Ключ не найден.' });
      }

      apiKeyInstance.role = role;
      await apiKeyInstance.save();

      logger.info(`Роль ключа (Начало: ${key.substring(0, 4)}...) обновлена на ${role}`); // Логируем часть ключа
      // Возвращаем обновленный объект ключа
      res.status(200).json({ message: 'Роль ключа обновлена.', apiKey: apiKeyInstance });
    } catch (error) {
      logger.error(`Ошибка при обновлении роли ключа (Начало: ${key.substring(0, 4)}...): ${error.message}`); // Логируем часть ключа
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Удаление ключа (только админ)
router.delete('/keys/:key',
    authorize(['admin']),
    [ // Валидация
      param('key').isString().notEmpty().withMessage('Не указан ключ в URL.')
    ],
    handleValidationErrors,
    async (req, res) => {
      const { key } = req.params;

      try {
        const apiKeyInstance = await ApiKey.findByPk(key);
        if (!apiKeyInstance) {
          logger.warn(`Попытка удалить несуществующий ключ: ${key.substring(0, 4)}...`); // Логируем часть ключа
          return res.status(404).json({ message: 'Ключ не найден.' });
        }

        await apiKeyInstance.destroy();
        logger.info(`API-ключ удален (Начало: ${key.substring(0, 4)}...)`); // Логируем часть ключа
        res.status(200).json({ message: 'Ключ удалён.' });
      } catch (error) {
        logger.error(`Ошибка при удалении ключа (Начало: ${key.substring(0, 4)}...): ${error.message}`); // Логируем часть ключа
        res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
      }
    }
  );


// --- Новые маршруты для включения/отключения ключей ---

/**
 * Обработчик для изменения статуса is_enabled ключа
 * @param {boolean} enableStatus - true для включения, false для отключения
 */
const setKeyEnabledStatus = (enableStatus) => {
    return async (req, res) => {
        const { key } = req.params;
        const keyPartForLog = key.substring(0, 4) + '...'; // Часть ключа для логов

        try {
            const apiKeyInstance = await ApiKey.findByPk(key);
            if (!apiKeyInstance) {
                logger.warn(`Попытка ${enableStatus ? 'включить' : 'отключить'} несуществующий ключ: ${keyPartForLog}`);
                return res.status(404).json({ message: 'Ключ не найден.' });
            }

            if (apiKeyInstance.is_enabled === enableStatus) {
                 return res.status(200).json({
                    message: `Ключ уже ${enableStatus ? 'включен' : 'отключен'}.`,
                    apiKey: apiKeyInstance
                 });
            }

            apiKeyInstance.is_enabled = enableStatus;
            await apiKeyInstance.save();

            const message = `Ключ ${enableStatus ? 'включен' : 'отключен'}.`;
            logger.info(`${message} Ключ (Начало: ${keyPartForLog})`);
            res.status(200).json({ message, apiKey: apiKeyInstance });
        } catch (error) {
            logger.error(`Ошибка при ${enableStatus ? 'включении' : 'отключении'} ключа (Начало: ${keyPartForLog}): ${error.message}`);
            res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
        }
    };
};

// Включение ключа (только админ)
router.patch('/keys/:key/enable',
    authorize(['admin']),
    [param('key').isString().notEmpty().withMessage('Не указан ключ в URL.')],
    handleValidationErrors,
    setKeyEnabledStatus(true) // Вызов обработчика с enableStatus = true
);

// Отключение ключа (только админ)
router.patch('/keys/:key/disable',
    authorize(['admin']),
    [param('key').isString().notEmpty().withMessage('Не указан ключ в URL.')],
    handleValidationErrors,
    setKeyEnabledStatus(false) // Вызов обработчика с enableStatus = false
);


module.exports = router;