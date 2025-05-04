// src/routes/auth.js
const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authenticateJwt = require('../middlewares/authenticateJwt'); // Импортируем JWT middleware
const { body, validationResult } = require('express-validator');

// Middleware для обработки ошибок валидации
const handleValidationErrors = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }
    next();
};

// Маршрут для входа пользователя по логину/паролю
router.post('/auth/login',
    [
        body('username').notEmpty().withMessage('Имя пользователя обязательно.'),
        body('password').notEmpty().withMessage('Пароль обязателен.')
    ],
    handleValidationErrors,
    authController.login
);

// Маршрут для валидации JWT токена
router.post('/auth/validate-token',
    authenticateJwt, // Этот маршрут требует валидный JWT токен
    authController.validateToken
);

module.exports = router;