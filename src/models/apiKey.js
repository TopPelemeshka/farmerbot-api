// src/models/apiKey.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const ApiKey = sequelize.define('ApiKey', {
  key: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false,
  },
  description: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  role: {
    type: DataTypes.ENUM('read_only', 'management', 'admin'),
    allowNull: false,
    defaultValue: 'read_only',
  },
  // Новое поле для включения/отключения ключа
  is_enabled: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true, // По умолчанию ключ включен
    comment: 'Флаг активности ключа (true - включен, false - отключен)'
  },
}, {
  tableName: 'api_keys',
  timestamps: false, // Отключаем автоматические timestamp'ы createdAt/updatedAt
});

module.exports = ApiKey;