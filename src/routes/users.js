// src/routes/users.js
const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { body, param, validationResult } = require('express-validator');
const authorize = require('../middlewares/authorize');

// Валидатор для UUID
const validateUUID = (paramName) => {
  return param(paramName)
    .isUUID()
    .withMessage(`${paramName} должен быть валидным UUID.`);
};

// Middleware для обработки ошибок валидации
const handleValidationErrors = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    next();
};

// ПРИМЕЧАНИЕ: Middleware authenticate и authorize(['admin']) будут применены в app.js
// для всех маршрутов, начинающихся с /api/admin

// GET /api/admin/users - Получить список всех пользователей
router.get('/users', userController.getAllUsers);

// POST /api/admin/users - Создать нового пользователя
router.post('/users',
    [
        body('username').isLength({ min: 3, max: 50 }).withMessage('Имя пользователя должно быть от 3 до 50 символов.'),
        body('password').isLength({ min: 6 }).withMessage('Пароль должен содержать не менее 6 символов.'),
        body('role').optional().isIn(['admin', 'management', 'read_only']).withMessage('Недопустимая роль.'),
        body('is_active').optional().isBoolean().withMessage('is_active должно быть true или false.')
    ],
    handleValidationErrors,
    userController.createUser
);

// GET /api/admin/users/:id - Получить пользователя по ID
router.get('/users/:id',
    validateUUID('id'),
    handleValidationErrors,
    userController.getUserById
);

// PATCH /api/admin/users/:id - Обновить роль или статус пользователя
router.patch('/users/:id',
    validateUUID('id'),
    [
        // Валидация необязательных полей
        body('role').optional().isIn(['admin', 'management', 'read_only']).withMessage('Недопустимая роль.'),
        body('is_active').optional().isBoolean().withMessage('is_active должно быть true или false.')
    ],
    handleValidationErrors,
    userController.updateUser
);

// PATCH /api/admin/users/:id/password - Сменить пароль пользователя
router.patch('/users/:id/password',
    validateUUID('id'),
    [
        body('newPassword').isLength({ min: 6 }).withMessage('Новый пароль должен содержать не менее 6 символов.')
    ],
    handleValidationErrors,
    userController.changePassword
);

// DELETE /api/admin/users/:id - Удалить пользователя
router.delete('/users/:id',
    validateUUID('id'),
    handleValidationErrors,
    userController.deleteUser
);

module.exports = router;