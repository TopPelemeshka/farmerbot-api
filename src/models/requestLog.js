// src/models/requestLog.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db'); // Импорт инициализированного Sequelize

const RequestLog = sequelize.define('RequestLog', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  method: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  url: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  headers: {
    type: DataTypes.JSONB,
    allowNull: false,
  },
  body: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  query: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  params: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  statusCode: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  responseTime: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  responseBody: { // Новое поле для тела ответа
    type: DataTypes.JSONB,
    allowNull: true,
  },
  errorMessage: { // Новое поле для сообщения об ошибке
    type: DataTypes.STRING,
    allowNull: true,
  },
  createdAt: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
  },
}, {
  tableName: 'request_logs',
  timestamps: false, // Уже есть поле createdAt
});

module.exports = RequestLog;
