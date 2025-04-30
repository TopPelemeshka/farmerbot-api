// src/controllers/scenarioController.js

const Scenario = require('../models/scenario');
const logger = require('../utils/logger');
const { v4: uuidv4 } = require('uuid');

// Вспомогательная функция для валидации структуры (можно расширить)
const validateScenarioStructure = (scenarioData) => {
  const errors = [];
  if (!scenarioData) return ['Отсутствуют данные сценария'];
  if (!scenarioData.name) errors.push('Отсутствует обязательное поле: name');
  if (scenarioData.is_active !== undefined && typeof scenarioData.is_active !== 'boolean') errors.push('Поле is_active должно быть булевым');
  if (!scenarioData.trigger_conditions) errors.push('Отсутствует обязательное поле: trigger_conditions');
  if (!scenarioData.action_sequence) errors.push('Отсутствует обязательное поле: action_sequence');

  // Простая проверка trigger_conditions (можно добавить рекурсивную)
  if (scenarioData.trigger_conditions) {
    if (scenarioData.trigger_conditions.operator && !Array.isArray(scenarioData.trigger_conditions.conditions)) {
      errors.push('trigger_conditions с operator должен содержать массив conditions');
    } else if (!scenarioData.trigger_conditions.operator && !scenarioData.trigger_conditions.type) {
       errors.push('trigger_conditions должен содержать operator и conditions, либо поле type');
    }
    // TODO: Добавить рекурсивную валидацию условий
  }

  // Простая проверка action_sequence (можно добавить рекурсивную)
  if (scenarioData.action_sequence) {
    if (!Array.isArray(scenarioData.action_sequence) || scenarioData.action_sequence.length === 0) {
      errors.push('action_sequence должен быть непустым массивом');
    } else {
      scenarioData.action_sequence.forEach((action, index) => {
        if (!action.type) errors.push(`Действие ${index + 1}: отсутствует поле type`);
        if (action.type === 'command' && (!action.device_id || !action.command_type)) {
          errors.push(`Действие command ${index + 1}: отсутствуют device_id или command_type`);
        }
        if (action.type === 'delay' && typeof action.duration_seconds !== 'number') {
          errors.push(`Действие delay ${index + 1}: отсутствует или некорректно поле duration_seconds`);
        }
      });
    }
  }
  return errors;
};

// Создание нового сценария
const createScenario = async (req, res) => {
  try {
    const scenarioData = req.body;
    const validationErrors = validateScenarioStructure(scenarioData);
    if (validationErrors.length > 0) {
      logger.warn(`Ошибка валидации при создании сценария: ${validationErrors.join('; ')}`);
      return res.status(400).json({ message: 'Ошибка валидации данных сценария.', errors: validationErrors });
    }

    const scenario = await Scenario.create({
      id: uuidv4(), // Генерируем ID здесь
      ...scenarioData,
      execution_status: 'idle', // Устанавливаем начальный статус
      current_action_index: 0,  // Начинаем с первого действия
      resume_at: null,          // Нет запланированного возобновления
      error_message: null,      // Нет ошибок
    });
    logger.info(`Создан новый сценарий: ID=${scenario.id}, Name=${scenario.name}`);
    res.status(201).json(scenario);
  } catch (error) {
    logger.error(`Ошибка при создании сценария: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера при создании сценария.' });
  }
};

// Получение списка всех сценариев
const getAllScenarios = async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    const { count, rows } = await Scenario.findAndCountAll({
      limit: parseInt(limit),
      offset,
      order: [['updatedAt', 'DESC']], // Сортировка по дате обновления
    });

    logger.info(`Получен список сценариев: ${rows.length} из ${count}`);
    res.status(200).json({
      total: count,
      page: parseInt(page),
      limit: parseInt(limit),
      total_pages: Math.ceil(count / parseInt(limit)),
      scenarios: rows,
    });
  } catch (error) {
    logger.error(`Ошибка при получении списка сценариев: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

// Получение информации о конкретном сценарии
const getScenarioById = async (req, res) => {
  try {
    const { id } = req.params;
    const scenario = await Scenario.findByPk(id);

    if (!scenario) {
      logger.warn(`Сценарий с ID=${id} не найден.`);
      return res.status(404).json({ message: 'Сценарий не найден.' });
    }

    logger.info(`Получена информация о сценарии: ID=${id}`);
    res.status(200).json(scenario);
  } catch (error) {
    logger.error(`Ошибка при получении сценария ID=${req.params.id}: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

// Полное обновление сценария
const updateScenario = async (req, res) => {
  try {
    const { id } = req.params;
    const scenarioData = req.body;

    const scenario = await Scenario.findByPk(id);
    if (!scenario) {
      logger.warn(`Попытка обновить несуществующий сценарий: ID=${id}`);
      return res.status(404).json({ message: 'Сценарий не найден.' });
    }

    const validationErrors = validateScenarioStructure(scenarioData);
    if (validationErrors.length > 0) {
      logger.warn(`Ошибка валидации при обновлении сценария ID=${id}: ${validationErrors.join('; ')}`);
      return res.status(400).json({ message: 'Ошибка валидации данных сценария.', errors: validationErrors });
    }

    // Сбрасываем статус при обновлении, чтобы движок перепроверил
    scenarioData.execution_status = 'idle';
    scenarioData.current_action_index = 0;
    scenarioData.resume_at = null;
    scenarioData.error_message = null;

    await scenario.update(scenarioData);
    logger.info(`Сценарий обновлен: ID=${id}`);
    res.status(200).json(scenario);
  } catch (error) {
    logger.error(`Ошибка при обновлении сценария ID=${req.params.id}: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера при обновлении сценария.' });
  }
};

// Частичное обновление сценария
const partiallyUpdateScenario = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const scenario = await Scenario.findByPk(id);
    if (!scenario) {
      logger.warn(`Попытка частичного обновления несуществующего сценария: ID=${id}`);
      return res.status(404).json({ message: 'Сценарий не найден.' });
    }

    // Запрещаем обновление некоторых полей через PATCH
    const forbiddenUpdates = ['id', 'createdAt', 'updatedAt', 'last_triggered_at', 'last_executed_at', 'execution_status', 'error_message', 'resume_at', 'current_action_index'];
    for (const key of forbiddenUpdates) {
      if (updates.hasOwnProperty(key)) {
        delete updates[key];
        logger.warn(`Попытка обновить запрещенное поле '${key}' для сценария ID=${id} через PATCH.`);
      }
    }

    // Валидация обновляемых полей (если нужно)
    // Например, если обновляются conditions или actions, их нужно валидировать
    if (updates.trigger_conditions || updates.action_sequence) {
        const tempScenarioData = { ...scenario.toJSON(), ...updates }; // Создаем временный объект для валидации
        const validationErrors = validateScenarioStructure(tempScenarioData);
         if (validationErrors.length > 0) {
           logger.warn(`Ошибка валидации при частичном обновлении сценария ID=${id}: ${validationErrors.join('; ')}`);
           return res.status(400).json({ message: 'Ошибка валидации данных сценария.', errors: validationErrors });
         }
    }

    // Если обновляется is_active, сбрасываем статус выполнения
    if (updates.hasOwnProperty('is_active')) {
       updates.execution_status = 'idle';
       updates.current_action_index = 0;
       updates.resume_at = null;
       updates.error_message = null;
    }


    await scenario.update(updates);
    logger.info(`Сценарий частично обновлен: ID=${id}`);
    res.status(200).json(scenario);
  } catch (error) {
    logger.error(`Ошибка при частичном обновлении сценария ID=${req.params.id}: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера при обновлении сценария.' });
  }
};

// Удаление сценария
const deleteScenario = async (req, res) => {
  try {
    const { id } = req.params;
    const scenario = await Scenario.findByPk(id);

    if (!scenario) {
      logger.warn(`Попытка удалить несуществующий сценарий: ID=${id}`);
      return res.status(404).json({ message: 'Сценарий не найден.' });
    }

    await scenario.destroy();
    logger.info(`Сценарий удален: ID=${id}`);
    res.status(200).json({ message: 'Сценарий успешно удален.' });
  } catch (error) {
    logger.error(`Ошибка при удалении сценария ID=${req.params.id}: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

// Активация сценария
const activateScenario = async (req, res) => {
  try {
    const { id } = req.params;
    const scenario = await Scenario.findByPk(id);

    if (!scenario) {
      logger.warn(`Попытка активировать несуществующий сценарий: ID=${id}`);
      return res.status(404).json({ message: 'Сценарий не найден.' });
    }

    if (scenario.is_active) {
      return res.status(200).json({ message: 'Сценарий уже активен.', scenario });
    }

    await scenario.update({
      is_active: true,
      execution_status: 'idle', // Сбрасываем статус при активации
      current_action_index: 0,
      resume_at: null,
      error_message: null,
    });
    logger.info(`Сценарий активирован: ID=${id}`);
    res.status(200).json({ message: 'Сценарий активирован.', scenario });
  } catch (error) {
    logger.error(`Ошибка при активации сценария ID=${req.params.id}: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

// Деактивация сценария
const deactivateScenario = async (req, res) => {
  try {
    const { id } = req.params;
    const scenario = await Scenario.findByPk(id);

    if (!scenario) {
      logger.warn(`Попытка деактивировать несуществующий сценарий: ID=${id}`);
      return res.status(404).json({ message: 'Сценарий не найден.' });
    }

    if (!scenario.is_active) {
      return res.status(200).json({ message: 'Сценарий уже неактивен.', scenario });
    }

    await scenario.update({
      is_active: false,
      execution_status: 'idle', // Сбрасываем статус при деактивации
      current_action_index: 0,
      resume_at: null,
      error_message: null,
    });
    logger.info(`Сценарий деактивирован: ID=${id}`);
    res.status(200).json({ message: 'Сценарий деактивирован.', scenario });
  } catch (error) {
    logger.error(`Ошибка при деактивации сценария ID=${req.params.id}: ${error.message}`, error.stack);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

module.exports = {
  createScenario,
  getAllScenarios,
  getScenarioById,
  updateScenario,
  partiallyUpdateScenario,
  deleteScenario,
  activateScenario,
  deactivateScenario,
};