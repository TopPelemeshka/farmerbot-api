// src/models/notification.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const Notification = sequelize.define('Notification', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  type: {
    type: DataTypes.ENUM('storage', 'system', 'security', 'device_error', 'scenario_error', 'info', 'device_maintenance'),
    allowNull: false,
    // comment: 'Тип уведомления...', // УДАЛЕНО
  },
  level: {
    type: DataTypes.ENUM('info', 'warning', 'error'),
    allowNull: false,
    defaultValue: 'info',
    // --- ИЗМЕНЕНИЕ: Комментарий удален ---
    // comment: 'Уровень важности уведомления', // УДАЛЕНО
  },
  message: {
    type: DataTypes.TEXT,
    allowNull: false,
    comment: 'Текст уведомления',
  },
  is_read: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
    comment: 'Флаг: прочитано ли уведомление администратором',
  },
  related_entity_id: {
    type: DataTypes.UUID,
    allowNull: true,
    comment: 'ID связанной сущности (например, устройства, сценария)',
  },
  related_entity_type: {
    type: DataTypes.STRING,
    allowNull: true,
    comment: 'Тип связанной сущности (например, device, scenario, key)',
  },
}, {
  tableName: 'notifications',
  timestamps: true,
  indexes: [
    { fields: ['is_read'] },
    { fields: ['type'] },
    { fields: ['level'] },
    { fields: ['createdAt'] },
  ],
  comment: 'Таблица для хранения системных уведомлений для администратора',
});

module.exports = Notification;