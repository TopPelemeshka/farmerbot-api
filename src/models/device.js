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
    allowNull: true,
  },
  module: {
    type: DataTypes.STRING,
    allowNull: false,
    validate: {
      notEmpty: {
        msg: 'Поле module обязательно для заполнения.',
      },
    },
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  port: {
    type: DataTypes.INTEGER,
    allowNull: false,
    validate: {
      min: 0,
      max: 65535,
    },
  },
  performance: {
    type: DataTypes.FLOAT,
    allowNull: true,
    validate: {
      isFloat: {
        msg: 'Поле performance должно быть числом.',
      },
      min: {
        args: [0],
        msg: 'Поле performance должно быть положительным числом.',
      },
    },
  },
}, {
  tableName: 'devices',
  timestamps: true,
  hooks: {
    beforeValidate: (device, options) => {
      const typesRequiringPerformance = ['irrigation', 'lamp', 'ventilation'];
      if (
        typesRequiringPerformance.includes(device.type) &&
        (device.performance === undefined || device.performance === null)
      ) {
        throw new Error(`Поле "performance" обязательно для устройства типа "${device.type}".`);
      }
    },
},
});

module.exports = Device;
