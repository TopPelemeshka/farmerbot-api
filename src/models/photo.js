// src/models/photo.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const Photo = sequelize.define('Photo', {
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
    allowNull: true, // Может быть null, если фото создано вне команды
    references: {
      model: 'commands',
      key: 'command_id',
    },
    onUpdate: 'CASCADE',
    onDelete: 'SET NULL',
  },
  filename: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  path: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  thumbnail_path: {
    type: DataTypes.STRING,
    allowNull: true, // Может быть null, если миниатюра не создана
  },
  medium_path: {
    type: DataTypes.STRING,
    allowNull: true, // Может быть null, если среднее изображение не создано
  },
  size: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  resolution: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  format: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  metadata: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: {},
  },
  timestamp: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
}, {
  tableName: 'photos',
  indexes: [
    {
      name: 'photos_device_id_idx',
      fields: ['device_id'],
    },
    {
      name: 'photos_timestamp_idx',
      fields: ['timestamp'],
    },
    {
      name: 'photos_command_id_idx',
      fields: ['command_id'],
    },
  ],
});

module.exports = Photo;