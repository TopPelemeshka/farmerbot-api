// src/models/device.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db'); // Импорт инициализированного Sequelize

const Device = sequelize.define('Device', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  type: {
    type: DataTypes.ENUM('sensor', 'camera', 'lamp', 'irrigation', 'manipulator', 'ventilation'),
    allowNull: false,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'inactive',
  },
  location: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  module: { // Поле для указания модуля устройства
    type: DataTypes.STRING,
    allowNull: false, // Сделаем обязательным для всех типов
    validate: {
      notEmpty: {
        msg: 'Поле module обязательно для заполнения.',
      },
      // Можно добавить кастомную валидацию, если необходимо
    },
  },
}, {
  tableName: 'devices',
  timestamps: true,
});

module.exports = Device;
