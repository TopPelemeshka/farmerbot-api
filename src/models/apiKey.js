// src/models/apiKey.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const ApiKey = sequelize.define('ApiKey', {
  key: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false,
  },
  description: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  role: {
    type: DataTypes.ENUM('read_only', 'management', 'admin'),
    allowNull: false,
    defaultValue: 'read_only',
  },
}, {
  tableName: 'api_keys',
  timestamps: false,
});

module.exports = ApiKey;
