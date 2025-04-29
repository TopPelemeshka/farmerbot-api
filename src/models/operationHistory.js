// src/models/operationHistory.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const OperationHistory = sequelize.define('OperationHistory', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  device_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: {
      model: 'devices',
      key: 'id',
    },
    onUpdate: 'CASCADE',
    onDelete: 'CASCADE',
  },
  command_id: {
    type: DataTypes.UUID,
    allowNull: true,
    references: {
        model: 'commands',
        key: 'command_id'
    },
    onUpdate: 'CASCADE',
    onDelete: 'SET NULL'
  },
  operation_type: {
    type: DataTypes.ENUM('irrigation', 'ventilation', 'lamps', 'sensor', 'camera', 'manipulator', 'other'),
    allowNull: false,
  },
  parameters: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  status_data: {
    type: DataTypes.JSONB,
    allowNull: true,
    comment: 'Результаты выполнения команды getStatus или другие данные о состоянии устройства'
  },
  success: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
  },
  timestamp: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
  },
}, {
  tableName: 'operation_histories', // Указываем имя таблицы явно
  timestamps: false, // У нас есть поле timestamp
  // Добавляем индексы для улучшения производительности запросов
  indexes: [
      { fields: ['device_id'] },
      { fields: ['timestamp'] },
      { fields: ['operation_type'] },
      { fields: ['command_id'] } // Индекс для поиска по command_id
  ]
});

module.exports = OperationHistory;