// src/models/operationHistory.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db'); // Убедитесь, что путь корректный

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
});

module.exports = OperationHistory;