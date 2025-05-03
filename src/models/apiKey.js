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
  is_enabled: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
    comment: 'Флаг активности ключа (true - включен, false - отключен)'
  },
  // createdAt и updatedAt будут добавлены автоматически Sequelize
}, {
  tableName: 'api_keys',
  timestamps: true, // <-- Изменено с false на true
});

module.exports = ApiKey;