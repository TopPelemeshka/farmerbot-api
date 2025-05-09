// src/controllers/scenarioController.js

const Scenario = require('../models/scenario');
const logger = require('../utils/logger');
const { v4: uuidv4 } = require('uuid');

// Вспомогательная функция для валидации структуры (можно расширить)
const validateBaseScenarioStructure = (scenarioData) => {
  const errors = [];
  if (!scenarioData) {
      errors.push('Отсутствуют данные сценария');
      return errors; // Если нет данных, дальше не проверяем
  }
  if (!scenarioData.name) errors.push('Отсутствует обязательное поле: name');
  if (scenarioData.is_active !== undefined && typeof scenarioData.is_active !== 'boolean') errors.push('Поле is_active должно быть булевым');
  
  // Проверка наличия trigger_conditions и action_sequence как объектов/массивов
  if (scenarioData.trigger_conditions === undefined || scenarioData.trigger_conditions === null || typeof scenarioData.trigger_conditions !== 'object') {
      errors.push('Отсутствует или некорректный формат обязательного поля: trigger_conditions (должен быть объектом).');
  }
  if (!scenarioData.action_sequence || !Array.isArray(scenarioData.action_sequence)) { // action_sequence должен быть массивом
      errors.push('Отсутствует или некорректный формат обязательного поля: action_sequence (должен быть массивом).');
  } else if (scenarioData.action_sequence.length === 0) {
      errors.push('action_sequence не может быть пустым.');
  } else {
      // Валидация action_sequence остается, так как она специфична для действий
      scenarioData.action_sequence.forEach((action, index) => {
        if (!action || typeof action !== 'object' || !action.type) {
          errors.push(`Действие ${index + 1} в action_sequence не имеет поля type.`);
        } else if (action.type === 'command') {
             if (!action.device_id || typeof action.device_id !== 'string') {
                  errors.push(`Действие command ${index + 1}: отсутствует или неверный device_id.`);
             }
             if (!action.command_type || typeof action.command_type !== 'string') {
                  errors.push(`Действие command ${index + 1}: отсутствует или неверный command_type.`);
             }
             if (action.parameters !== undefined && (typeof action.parameters !== 'object' || action.parameters === null)) {
                  errors.push(`Действие command ${index + 1}: parameters должен быть объектом (или отсутствовать).`);
             }
          } else if (action.type === 'delay') {
             if (typeof action.duration_seconds !== 'number' || action.duration_seconds <= 0) {
                 errors.push(`Действие delay ${index + 1}: duration_seconds должен быть положительным числом.`);
             }
          } else {
              errors.push(`Действие ${index + 1}: неизвестный тип действия "${action.type}". Допустимые типы: command, delay.`);
          }
        });
  }
  return errors;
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

// Создание нового сценария
const createScenario = async (req, res, next) => { // Добавляем next
  try {
    const scenarioData = req.body;
    // Используем обновленный базовый валидатор
    const validationErrors = validateBaseScenarioStructure(scenarioData); 
    if (validationErrors.length > 0) {
      logger.warn(`Ошибка базовой валидации при создании сценария: ${validationErrors.join('; ')}`);
      return res.status(400).json({ message: 'Ошибка валидации данных сценария.', errors: validationErrors });
    }

    // Детальная валидация trigger_conditions и action_sequence будет выполнена на уровне модели Sequelize
    const scenario = await Scenario.create({
      id: uuidv4(),
      ...scenarioData,
      execution_status: 'idle',
      current_action_index: 0,
      resume_at: null,
      error_message: null,
    });
    logger.info(`Создан новый сценарий: ID=${scenario.id}, Name=${scenario.name}`);
    res.status(201).json(scenario);
  } catch (error) {
    // Ошибки от Sequelize (включая кастомный валидатор trigger_conditions) будут пойманы здесь
    if (error.name === 'SequelizeValidationError') {
        const modelErrors = error.errors.map(e => e.message);
        logger.warn(`Ошибка Sequelize валидации при создании сценария: ${modelErrors.join('; ')}`, { originalError: error });
        return res.status(400).json({ message: 'Ошибка валидации данных сценария.', errors: modelErrors });
    }
    logger.error(`Ошибка при создании сценария: ${error.message}`, error.stack);
    // Передаем в централизованный обработчик
    next(error); 
  }
};

// Полное обновление сценария
const updateScenario = async (req, res, next) => { // Добавляем next
  try {
    const { id } = req.params;
    const scenarioData = req.body;

    const scenario = await Scenario.findByPk(id);
    if (!scenario) {
      logger.warn(`Попытка обновить несуществующий сценарий: ID=${id}`);
      return res.status(404).json({ message: 'Сценарий не найден.' });
    }

    // Используем обновленный базовый валидатор
    const validationErrors = validateBaseScenarioStructure(scenarioData);
    if (validationErrors.length > 0) {
      logger.warn(`Ошибка базовой валидации при обновлении сценария ID=${id}: ${validationErrors.join('; ')}`);
      return res.status(400).json({ message: 'Ошибка валидации данных сценария.', errors: validationErrors });
    }

    // Детальная валидация trigger_conditions и action_sequence будет выполнена на уровне модели Sequelize при .update()
    scenarioData.execution_status = 'idle';
    scenarioData.current_action_index = 0;
    scenarioData.resume_at = null;
    scenarioData.error_message = null;

    await scenario.update(scenarioData);
    logger.info(`Сценарий обновлен: ID=${id}`);
    res.status(200).json(scenario);
  } catch (error) {
    if (error.name === 'SequelizeValidationError') {
        const modelErrors = error.errors.map(e => e.message);
        logger.warn(`Ошибка Sequelize валидации при обновлении сценария ID=${req.params.id}: ${modelErrors.join('; ')}`, { originalError: error });
        return res.status(400).json({ message: 'Ошибка валидации данных сценария.', errors: modelErrors });
    }
    logger.error(`Ошибка при обновлении сценария ID=${req.params.id}: ${error.message}`, error.stack);
    next(error);
  }
};

// Частичное обновление сценария
const partiallyUpdateScenario = async (req, res, next) => { // Добавляем next
  try {
    const { id } = req.params;
    const updates = req.body;

    const scenario = await Scenario.findByPk(id);
    if (!scenario) {
      logger.warn(`Попытка частичного обновления несуществующего сценария: ID=${id}`);
      return res.status(404).json({ message: 'Сценарий не найден.' });
    }

    const forbiddenUpdates = ['id', 'createdAt', 'updatedAt', 'last_triggered_at', 'last_executed_at', 'execution_status', 'error_message', 'resume_at', 'current_action_index'];
    for (const key of forbiddenUpdates) {
      if (updates.hasOwnProperty(key)) {
        delete updates[key];
        logger.warn(`Попытка обновить запрещенное поле '${key}' для сценария ID=${id} через PATCH.`);
      }
    }

    // Базовая валидация обновляемых полей
    if (updates.hasOwnProperty('name') && (updates.name === null || updates.name === '')) {
        return res.status(400).json({ message: 'Ошибка валидации данных сценария.', errors: ['Имя сценария не может быть пустым.'] });
    }
    if (updates.hasOwnProperty('is_active') && typeof updates.is_active !== 'boolean') {
        return res.status(400).json({ message: 'Ошибка валидации данных сценария.', errors: ['Поле is_active должно быть булевым.'] });
    }
    // Если обновляются trigger_conditions или action_sequence, они будут провалидированы моделью
    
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
     if (error.name === 'SequelizeValidationError') {
        const modelErrors = error.errors.map(e => e.message);
        logger.warn(`Ошибка Sequelize валидации при частичном обновлении сценария ID=${req.params.id}: ${modelErrors.join('; ')}`, { originalError: error });
        return res.status(400).json({ message: 'Ошибка валидации данных сценария.', errors: modelErrors });
    }
    logger.error(`Ошибка при частичном обновлении сценария ID=${req.params.id}: ${error.message}`, error.stack);
    next(error);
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