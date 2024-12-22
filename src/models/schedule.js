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
  // Добавляем новый тип sensor_periodic
  schedule_type: {
    type: DataTypes.ENUM('interval', 'range', 'custom_times', 'periodic', 'sensor_periodic'),
    allowNull: false,
  },
  // Для других типов устройств поле interval будем считать за минуты,
  // а для sensor_periodic — за секунды.
  interval: {
    type: DataTypes.INTEGER, // число (минуты или секунды в зависимости от типа расписания)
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
    type: DataTypes.FLOAT, // Объём воды в мл (для устройств, где это нужно)
    allowNull: true,
  },
}, {
  tableName: 'schedules',
});

module.exports = Schedule;
