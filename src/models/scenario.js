// src/models/scenario.js

const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

// Эта функция теперь будет валидировать ОДИН узел (либо одиночное условие, либо группу)
// Рекурсия будет происходить только для элементов массива 'conditions' внутри группы.
const validateSingleTriggerNodeOrGroup = (node) => {
  if (!node || typeof node !== 'object') {
    return ['Условие/группа должна быть объектом.'];
  }

  // Случай 1: Одиночное условие (определяется по наличию 'type')
  if (node.type !== undefined) {
    if (node.operator && (node.operator === 'AND' || node.operator === 'OR')) {
      return [`Одиночное условие типа "${node.type}" не должно содержать логический оператор "${node.operator}". Используйте группу условий.`];
    }
    if (node.conditions !== undefined) {
      return [`Одиночное условие типа "${node.type}" не должно содержать поле "conditions". Используйте группу условий.`];
    }

    if (!['device_data', 'time', 'interval'].includes(node.type)) {
      return [`Недопустимый тип условия: ${node.type}`];
    }

    if (node.type === 'device_data') {
      if (!node.device_id || typeof node.device_id !== 'string') return ['Условие device_data: отсутствует или неверный device_id.'];
      if (!node.data_field || typeof node.data_field !== 'string') return ['Условие device_data: отсутствует или неверный data_field.'];
      if (!node.operator || !['>', '<', '>=', '<=', '==', '!='].includes(node.operator)) {
          return [`Условие device_data: недопустимый оператор сравнения: ${node.operator}`];
      }
      if (node.value === undefined) return ['Условие device_data: отсутствует value.'];
    } else if (node.type === 'time') {
      if (!node.time_operator || !['at', 'before', 'after'].includes(node.time_operator)) return [`Условие time: недопустимый time_operator: ${node.time_operator}`];
      if (!node.time_value || !/^\d{2}:\d{2}$/.test(node.time_value)) return ['Условие time: time_value должен быть в формате HH:MM.'];
      if (node.days_of_week !== undefined && node.days_of_week !== null) {
        if (!Array.isArray(node.days_of_week) || node.days_of_week.some(d => typeof d !== 'number' || d < 0 || d > 6)) {
            return ['Условие time: days_of_week должен быть массивом чисел от 0 до 6, или null.'];
        }
      }
    } else if (node.type === 'interval') {
      if (typeof node.interval_minutes !== 'number' || node.interval_minutes <= 0) {
        return ['Условие interval: interval_minutes должен быть положительным числом.'];
      }
    }
    return []; // Нет ошибок для одиночного условия
  }
  // Случай 2: Группа условий (определяется по наличию 'operator' AND/OR и массива 'conditions')
  else if ((node.operator === 'AND' || node.operator === 'OR') && Array.isArray(node.conditions)) {
    if (node.type !== undefined) { // У группы не должно быть type
        return [`Группа условий с оператором "${node.operator}" не должна содержать поле "type".`];
    }
    if (node.conditions.length === 0) {
      return [`Группа с оператором ${node.operator} должна содержать непустой массив conditions.`];
    }
    // Рекурсивно валидируем КАЖДОЕ условие внутри группы
    return node.conditions.flatMap((subNode, index) =>
        validateSingleTriggerNodeOrGroup(subNode).map(err => `Ошибка в conditions[${index}]: ${err}`)
    );
  }
  // Случай 3: Некорректная структура
  else {
    // Собираем информацию о том, что есть, чтобы помочь в отладке
    let errorHint = 'Неизвестная структура узла.';
    if (node.operator && !Array.isArray(node.conditions)) errorHint = `Узел с оператором "${node.operator}" должен иметь массив "conditions".`;
    else if (node.operator && !['AND', 'OR'].includes(node.operator)) errorHint = `Недопустимый логический оператор "${node.operator}".`;
    else if (!node.operator && node.conditions) errorHint = `Узел с "conditions" должен иметь логический "operator" (AND/OR).`;
    else if (!node.type && !node.operator) errorHint = `Узел условия должен иметь либо "type", либо "operator".`;

    return [`Узел условия имеет некорректную структуру. ${errorHint}`];
  }
};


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
        console.log("==== VALIDATING TRIGGER STRUCTURE (model) ====");
        console.log("Value received by isValidTriggerStructure:", JSON.stringify(value, null, 2));
        
        if (!value || typeof value !== 'object') {
            // Эта ошибка теперь должна обрабатываться validateSingleTriggerNodeOrGroup
            throw new Error('trigger_conditions должен быть объектом.');
        }
        // Вызываем обновленный валидатор для объекта trigger_conditions верхнего уровня
        const errors = validateSingleTriggerNodeOrGroup(value);
        if (errors.length > 0) {
          console.error("Ошибка валидации trigger_conditions (model):", JSON.stringify(value, null, 2), "Ошибки:", errors);
          throw new Error(`Некорректная структура trigger_conditions: ${errors.join('; ')}`);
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
          if (action.type === 'command') {
             if (!action.device_id || typeof action.device_id !== 'string') {
                  throw new Error(`Действие command ${index + 1}: отсутствует или неверный device_id.`);
             }
             if (!action.command_type || typeof action.command_type !== 'string') {
                  throw new Error(`Действие command ${index + 1}: отсутствует или неверный command_type.`);
             }
             if (action.parameters !== undefined && (typeof action.parameters !== 'object' || action.parameters === null)) {
                  throw new Error(`Действие command ${index + 1}: parameters должен быть объектом (или отсутствовать).`);
             }
          } else if (action.type === 'delay') {
             if (typeof action.duration_seconds !== 'number' || action.duration_seconds <= 0) {
                 throw new Error(`Действие delay ${index + 1}: duration_seconds должен быть положительным числом.`);
             }
          } else {
              throw new Error(`Действие ${index + 1}: неизвестный тип действия "${action.type}". Допустимые типы: command, delay.`);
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
  execution_status: {
    type: DataTypes.STRING, 
    allowNull: false,
    defaultValue: 'idle',
    comment: 'Текущий статус выполнения сценария',
    validate: { 
      isIn: {
        args: [['idle', 'triggered', 'running', 'delayed', 'failed']],
        msg: "Статус выполнения должен быть одним из: 'idle', 'triggered', 'running', 'delayed', 'failed'"
      }
    }
  },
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