// src/models/scenario.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const Scenario = sequelize.define('Scenario', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
    comment: 'Название сценария',
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
    comment: 'Описание сценария',
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
    comment: 'Флаг активности сценария (true - активен, false - неактивен)',
  },
  trigger_conditions: {
    type: DataTypes.JSONB,
    allowNull: false,
    comment: 'Структура условий срабатывания сценария (JSONB)',
    validate: {
      isValidTriggerStructure(value) {
        if (!value || (typeof value !== 'object') || !value.operator || !Array.isArray(value.conditions)) {
           if (!value || !value.type) { // Allow single condition without AND/OR wrapper
             throw new Error('Структура trigger_conditions должна содержать type или operator и массив conditions.');
           }
        }
      }
    }
  },
  action_sequence: {
    type: DataTypes.JSONB,
    allowNull: false,
    comment: 'Массив объектов, описывающих последовательность действий (JSONB)',
    validate: {
      isValidActionSequence(value) {
        if (!Array.isArray(value)) {
          throw new Error('action_sequence должен быть массивом.');
        }
        if (value.length === 0) {
           throw new Error('action_sequence не может быть пустым.');
        }
        value.forEach((action, index) => {
          if (!action || typeof action !== 'object' || !action.type) {
            throw new Error(`Действие ${index + 1} в action_sequence не имеет поля type.`);
          }
          if (action.type === 'command' && (!action.device_id || !action.command_type)) {
            throw new Error(`Действие command ${index + 1} должно содержать device_id и command_type.`);
          }
          if (action.type === 'delay' && typeof action.duration_seconds !== 'number') {
            throw new Error(`Действие delay ${index + 1} должно содержать числовое поле duration_seconds.`);
          }
        });
      }
    }
  },
  last_triggered_at: {
    type: DataTypes.DATE,
    allowNull: true,
    comment: 'Время последнего успешного срабатывания триггера',
  },
  last_executed_at: {
    type: DataTypes.DATE,
    allowNull: true,
    comment: 'Время последнего полного выполнения всех действий сценария',
  },
  // --- ИЗМЕНЕНИЕ ТИПА ПОЛЯ ---
  execution_status: {
    // type: DataTypes.ENUM('idle', 'triggered', 'running', 'delayed', 'failed'), // Заменяем ENUM
    type: DataTypes.STRING, // Используем STRING
    allowNull: false,
    defaultValue: 'idle',
    comment: 'Текущий статус выполнения сценария',
    validate: { // Добавляем валидацию на уровне модели
      isIn: {
        args: [['idle', 'triggered', 'running', 'delayed', 'failed']],
        msg: "Статус выполнения должен быть одним из: 'idle', 'triggered', 'running', 'delayed', 'failed'"
      }
    }
  },
  // --- КОНЕЦ ИЗМЕНЕНИЯ ---
  resume_at: {
    type: DataTypes.DATE,
    allowNull: true,
    comment: 'Время, когда следует возобновить выполнение после задержки',
  },
  current_action_index: {
    type: DataTypes.INTEGER,
    allowNull: true,
    defaultValue: 0,
    comment: 'Индекс текущего выполняемого действия в action_sequence',
  },
  error_message: {
    type: DataTypes.TEXT,
    allowNull: true,
    comment: 'Сообщение об ошибке при неудачном выполнении',
  },
}, {
  tableName: 'scenarios',
  timestamps: true,
  indexes: [
    { fields: ['is_active'] },
    { fields: ['execution_status'] }
  ]
});

module.exports = Scenario;