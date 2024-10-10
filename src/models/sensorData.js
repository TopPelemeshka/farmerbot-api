// src/models/sensorData.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const SensorData = sequelize.define('SensorData', {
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
  temperature: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  humidity: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  co2: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  light_intensity: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  soil_moisture: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  soil_ph: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  pressure: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  oxygen: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  uv_index: {
    type: DataTypes.FLOAT,
    allowNull: true,
  },
  timestamp: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
  },
}, {
  tableName: 'sensor_data',
  timestamps: false,
});

module.exports = SensorData;
