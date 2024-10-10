// src/models/schedule.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db'); // Убедитесь, что путь корректный

const Schedule = sequelize.define('Schedule', {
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
  schedule_type: {
    type: DataTypes.ENUM('interval', 'range', 'custom_times', 'periodic'),
    allowNull: false,
  },
  interval: {
    type: DataTypes.INTEGER, // В минутах
    allowNull: true,
  },
  time_ranges: {
    type: DataTypes.ARRAY(DataTypes.JSONB), // [{ range: '12:00-13:00', power: 50 }, ...]
    allowNull: true,
  },
  custom_times: {
    type: DataTypes.ARRAY(DataTypes.JSONB), // [{ time: '15:00', volume: 300 }, ...]
    allowNull: true,
  },
  volume: {
    type: DataTypes.FLOAT, // Объём воды в мл
    allowNull: true,
  },
});

module.exports = Schedule;
