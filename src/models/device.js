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
    type: DataTypes.ENUM('sensor', 'camera', 'lamp', 'irrigation', 'manipulator', 'ventilation', 'other'),
    allowNull: false,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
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
    defaultValue: false,
  },
  // Модифицированное поле port - теперь не обязательно
  port: {
    type: DataTypes.INTEGER,
    allowNull: true,
    validate: {
      min: 0,
      max: 65535,
    },
  },
  // Новое поле - тип интерфейса подключения
  interface_type: {
    type: DataTypes.STRING(20), // Изменено на STRING вместо ENUM для совместимости
    allowNull: false,
    defaultValue: 'USB',
  },
  // Новое поле - конфигурация интерфейса
  interface_config: {
    type: DataTypes.JSONB,
    allowNull: true,
    defaultValue: {},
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
  status_poll_interval_minutes: {
    type: DataTypes.INTEGER,
    allowNull: true,
    defaultValue: null, // null означает использование глобального интервала
    validate: {
      min: 1 // Минимальный интервал - 1 минута
    },
    comment: 'Интервал опроса статуса (getStatus) в минутах. null - использовать глобальный.'
  },
  data_poll_interval_minutes: {
    type: DataTypes.INTEGER,
    allowNull: true,
    defaultValue: null, // null означает использование глобального интервала
    validate: {
      min: 1 // Минимальный интервал - 1 минута
    },
    comment: 'Интервал опроса данных (getData для сенсоров) в минутах. null - использовать глобальный.'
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
      
      // Проверяем наличие обязательного поля interface_type
      if (!device.interface_type) {
        throw new Error('Поле "interface_type" обязательно для заполнения.');
      }
      
      // Проверка конфигурации RS485 (если указан этот тип интерфейса)
      if (device.interface_type === 'RS485' && 
          (!device.interface_config || !device.interface_config.device_address)) {
        throw new Error('Для интерфейса RS485 обязательно указать адрес устройства в interface_config.device_address.');
      }
    },
  },
});

module.exports = Device;