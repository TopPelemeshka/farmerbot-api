// src/routes/photos.js

const express = require('express');
const router = express.Router();
const photoController = require('../controllers/photoController');
const { param, query, body, validationResult } = require('express-validator');
const authorize = require('../middlewares/authorize');

// Валидатор для UUID
const validateUUID = (paramName) => {
  return param(paramName)
    .isUUID()
    .withMessage(`${paramName} должен быть валидным UUID.`);
};

// Получение списка всех фотографий с пагинацией и фильтрацией
router.get('/',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  [
    query('page').optional().isInt({ min: 1 }).withMessage('page должен быть положительным числом.'),
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit должен быть числом от 1 до 100.'),
    query('device_id').optional().isUUID().withMessage('device_id должен быть валидным UUID.'),
    query('start_date').optional().isISO8601().withMessage('start_date должен быть в формате ISO8601.'),
    query('end_date').optional().isISO8601().withMessage('end_date должен быть в формате ISO8601.'),
    query('sort').optional().isIn(['newest', 'oldest', 'size_asc', 'size_desc']).withMessage('sort должен быть одним из: newest, oldest, size_asc, size_desc.')
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  photoController.getPhotos
);

// Получение метаданных фотографии по ID
router.get('/:photoId',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  [
    validateUUID('photoId')
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  photoController.getPhotoById
);

// Просмотр полноразмерной фотографии
router.get('/:photoId/view',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  [
    validateUUID('photoId')
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  photoController.viewPhoto
);

// Просмотр миниатюры фотографии
router.get('/:photoId/thumbnail',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  [
    validateUUID('photoId')
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  photoController.viewThumbnail
);

// Просмотр фотографии среднего размера
router.get('/:photoId/medium',
  authorize(['admin', 'management', 'read_only']), // Доступно для всех ролей
  [
    validateUUID('photoId')
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  photoController.viewMedium
);

// Удаление фотографии
router.delete('/:photoId',
  authorize(['admin', 'management']), // Только admin и management могут удалять фотографии
  [
    validateUUID('photoId')
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  photoController.deletePhoto
);

// Обновление описания фотографии
router.patch('/:photoId/description',
  authorize(['admin', 'management']), // Только admin и management могут обновлять описание
  [
    validateUUID('photoId'),
    body('description').isString().notEmpty().withMessage('description обязателен и должен быть строкой.')
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    next();
  },
  photoController.updatePhotoDescription
);

// Маршрут для создания тестового фото (только для тестов)
router.post('/test-create',
  (req, res, next) => {
    // Проверяем, что мы в тестовом режиме
    if (process.env.NODE_ENV !== 'test' && process.env.TESTING !== 'true') {
      return res.status(403).json({ message: 'Этот маршрут доступен только в тестовом режиме.' });
    }
    next();
  },
  authorize(['admin']), // Только для администраторов
  photoController.createTestPhoto
);

module.exports = router;