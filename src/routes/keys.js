// src/routes/keys.js

const express = require('express');
const router = express.Router();
const { body, param, validationResult } = require('express-validator');
const ApiKey = require('../models/apiKey');
const authorize = require('../middlewares/authorize');

// Получение списка всех ключей (только админ)
router.get('/keys',
  authorize(['admin']),
  async (req, res) => {
    try {
      const allKeys = await ApiKey.findAll();
      res.status(200).json(allKeys);
    } catch (error) {
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Создание ключа (только админ)
router.post('/keys',
  authorize(['admin']),
  body('key').isString().notEmpty(),
  body('role').isIn(['read_only', 'management', 'admin']).withMessage('Некорректная роль.'),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { key, description, role } = req.body;

    try {
      const [apiKeyInstance, created] = await ApiKey.findOrCreate({
        where: { key },
        defaults: { description, role },
      });

      if (!created) {
        return res.status(409).json({ message: 'Такой ключ уже существует.' });
      }

      res.status(201).json({ message: 'Ключ создан.', apiKey: apiKeyInstance });
    } catch (error) {
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Изменение роли ключа (только админ)
router.patch('/keys/:key',
  authorize(['admin']),
  param('key').isString().notEmpty(),
  body('role').isIn(['read_only', 'management', 'admin']).withMessage('Некорректная роль.'),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { key } = req.params;
    const { role } = req.body;

    try {
      const apiKeyInstance = await ApiKey.findByPk(key);
      if (!apiKeyInstance) {
        return res.status(404).json({ message: 'Ключ не найден.' });
      }

      apiKeyInstance.role = role;
      await apiKeyInstance.save();

      res.status(200).json({ message: 'Роль ключа обновлена.', apiKey: apiKeyInstance });
    } catch (error) {
      res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
    }
  }
);

// Удаление ключа (только админ)
router.delete('/keys/:key',
    authorize(['admin']),
    param('key').isString().notEmpty(),
    async (req, res) => {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }
  
      const { key } = req.params;
  
      try {
        const apiKeyInstance = await ApiKey.findByPk(key);
        if (!apiKeyInstance) {
          return res.status(404).json({ message: 'Ключ не найден.' });
        }
  
        await apiKeyInstance.destroy();
        res.status(200).json({ message: 'Ключ удалён.' });
      } catch (error) {
        res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
      }
    }
  );

  
module.exports = router;
