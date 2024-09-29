// src/models/command.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db'); // Импорт инициализированного Sequelize

const Command = sequelize.define('Command', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  command_id: {
    type: DataTypes.UUID,
    allowNull: false,
    unique: true,
    defaultValue: DataTypes.UUIDV4,
  },
  device_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: {
      model: 'devices', // Имя таблицы устройств
      key: 'id',
    },
    onUpdate: 'CASCADE',
    onDelete: 'CASCADE',
  },
  command_type: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  parameters: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  status: {
    type: DataTypes.ENUM('queued', 'executed', 'failed'),
    allowNull: false,
    defaultValue: 'queued',
  },
  created_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
  executed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'commands',
  timestamps: false, // Отключаем автоматическое добавление createdAt и updatedAt
});

module.exports = Command;
