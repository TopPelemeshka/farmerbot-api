// src/services/scenarioEngine.js

const { Op } = require('sequelize');
const Scenario = require('../models/scenario');
const OperationHistory = require('../models/operationHistory');
const { sendCommand } = require('../producers/sendCommand');
const logger = require('../utils/logger');

const ENGINE_INTERVAL_MS = 10000; // Проверять каждые 10 секунд
let engineIntervalId = null;

/**
 * Получает последнее значение указанного поля для устройства из истории операций.
 * @param {string} deviceId - ID устройства.
 * @param {string} fieldPath - Путь к полю данных (может быть вложенным, например, 'state.is_active').
 * @returns {Promise<any>} - Последнее значение поля или null, если не найдено.
 */
const getLatestDeviceData = async (deviceId, fieldPath) => {
  // --- ЛОГ: Начало поиска данных ---
  logger.debug(`[Engine][Data] Поиск данных для ${deviceId}, поле: ${fieldPath}`);
  try {
    const lastOp = await OperationHistory.findOne({
      where: {
        device_id: deviceId,
        status_data: { [Op.ne]: null },
        success: true,
      },
      order: [['timestamp', 'DESC']],
      attributes: ['status_data', 'timestamp'],
    });

    if (!lastOp || !lastOp.status_data) {
       // --- ЛОГ: Данные не найдены ---
       logger.debug(`[Engine][Data] Нет данных в истории для ${deviceId}`);
      return null;
    }

    // --- ЛОГ: Найденные данные ---
    logger.debug(`[Engine][Data] Последняя запись для ${deviceId} (${lastOp.timestamp}): ${JSON.stringify(lastOp.status_data)}`);

    const fields = fieldPath.split('.');
    let value = lastOp.status_data;

    for (const field of fields) {
      if (value && typeof value === 'object' && field in value) {
        value = value[field];
      } else {
         // --- ЛОГ: Поле не найдено ---
         logger.debug(`[Engine][Data] Поле '${field}' не найдено в status_data для ${deviceId} в пути '${fieldPath}'`);
        return null;
      }
    }

    // --- ЛОГ: Значение найдено ---
    logger.debug(`[Engine][Data] Найдено значение для ${deviceId}, поле ${fieldPath}: ${JSON.stringify(value)}`);
    return value;
  } catch (error) {
    logger.error(`[Engine][Data] Ошибка при получении данных для ${deviceId}, поле ${fieldPath}: ${error.message}`);
    return null;
  }
};

/**
 * Сравнивает значение с условием.
 * @param {*} currentValue - Текущее значение.
 * @param {string} operator - Оператор сравнения.
 * @param {*} targetValue - Целевое значение.
 * @returns {boolean} - Результат сравнения.
 */
const compareValues = (currentValue, operator, targetValue) => {
  if (currentValue === null || currentValue === undefined) {
    // --- ЛОГ: Сравнение невозможно ---
    logger.debug(`[Engine][Compare] Сравнение невозможно: текущее значение null/undefined (Оператор: ${operator}, Цель: ${targetValue})`);
    return false;
  }

  let current = currentValue;
  let target = targetValue;

  if (typeof targetValue === 'number' && typeof current !== 'number') {
    current = parseFloat(current);
  } else if (typeof targetValue === 'boolean') {
    // Приводим к boolean более строго
    current = String(current).toLowerCase() === 'true' || current === 1 || current === '1';
    target = String(target).toLowerCase() === 'true'; // Приводим и цель к boolean
  } else if (typeof targetValue === 'string' && typeof current !== 'string') {
     current = String(current);
  }

  // --- ЛОГ: Значения перед сравнением ---
  logger.debug(`[Engine][Compare] Сравнение: ${JSON.stringify(current)} ${operator} ${JSON.stringify(target)}`);

  switch (operator) {
    case '>': return current > target;
    case '<': return current < target;
    case '>=': return current >= target;
    case '<=': return current <= target;
    // Используем строгое сравнение для boolean и нестрогое для остального
    case '==': return typeof target === 'boolean' ? current === target : current == target;
    case '!=': return typeof target === 'boolean' ? current !== target : current != target;
    default:
      logger.warn(`[Engine][Compare] Неизвестный оператор сравнения: ${operator}`);
      return false;
  }
};

/**
 * Оценивает условия триггера для сценария.
 * @param {Scenario} scenario - Экземпляр модели Scenario.
 * @returns {Promise<boolean>} - true, если условия выполнены.
 */
const evaluateTriggers = async (scenario) => {
  const conditions = scenario.trigger_conditions;
  const now = new Date();

  // --- ЛОГ: Начало оценки триггеров ---
  logger.debug(`[Engine][Trigger] Оценка триггеров для сценария ID=${scenario.id}`);

  const evaluate = async (condition) => {
    // --- ЛОГ: Оценка конкретного условия ---
    logger.debug(`[Engine][Trigger] Оценка условия: ${JSON.stringify(condition)}`);
    try {
      switch (condition.type) {
        case 'device_data':
          const currentValue = await getLatestDeviceData(condition.device_id, condition.data_field);
          if (currentValue === null) {
             logger.debug(`[Engine][Trigger] evaluate: Нет данных для ${condition.device_id}.${condition.data_field}. Результат: false`);
             return false;
          }
          const result = compareValues(currentValue, condition.operator, condition.value);
          logger.debug(`[Engine][Trigger] evaluate device_data: ${condition.device_id}.${condition.data_field} (${currentValue}) ${condition.operator} ${condition.value} -> ${result}`);
          return result;

        case 'time':
          const [targetHour, targetMinute] = condition.time_value.split(':').map(Number);
          const currentHour = now.getHours();
          const currentMinute = now.getMinutes();
          const currentTotalMinutes = currentHour * 60 + currentMinute;
          const targetTotalMinutes = targetHour * 60 + targetMinute;

          if (Array.isArray(condition.days_of_week) && condition.days_of_week.length > 0) {
            const currentDay = now.getDay();
            if (!condition.days_of_week.includes(currentDay)) {
               logger.debug(`[Engine][Trigger] evaluate time: Не тот день недели (${currentDay}) для сценария ${scenario.id}. Результат: false`);
               return false;
            }
          }

          let timeResult = false;
          switch (condition.time_operator) {
            case 'at':
              timeResult = currentHour === targetHour && currentMinute === targetMinute;
              break;
            case 'before':
              timeResult = currentTotalMinutes < targetTotalMinutes;
              break;
            case 'after':
              timeResult = currentTotalMinutes > targetTotalMinutes;
              break;
          }
          logger.debug(`[Engine][Trigger] evaluate time: ${condition.time_value} (${condition.time_operator}), сейчас ${currentHour}:${currentMinute} -> ${timeResult}`);
          return timeResult;

        case 'interval':
          if (!scenario.last_triggered_at) {
             logger.debug(`[Engine][Trigger] evaluate interval: Первый запуск для сценария ${scenario.id}. Результат: true`);
            return true;
          }
          const intervalMs = condition.interval_minutes * 60 * 1000;
          const timeSinceLastTrigger = now.getTime() - new Date(scenario.last_triggered_at).getTime();
          const intervalResult = timeSinceLastTrigger >= intervalMs;
           logger.debug(`[Engine][Trigger] evaluate interval: ${condition.interval_minutes} мин. Прошло ${Math.round(timeSinceLastTrigger/60000)} мин. -> ${intervalResult}`);
          return intervalResult;

        default:
          logger.warn(`[Engine][Trigger] Неизвестный тип условия: ${condition.type}. Результат: false`);
          return false;
      }
    } catch (evalError) {
      logger.error(`[Engine][Trigger] Ошибка при оценке условия ${JSON.stringify(condition)}: ${evalError.message}`);
      return false;
    }
  };

  const evaluateGroup = async (group) => {
    // --- ЛОГ: Оценка группы условий ---
    logger.debug(`[Engine][Trigger] Оценка группы: ${JSON.stringify(group?.operator)}`);
    if (!group || !group.conditions || !group.operator) {
       if (group && group.type) {
         return await evaluate(group);
       }
       logger.warn(`[Engine][Trigger] Некорректная структура группы условий: ${JSON.stringify(group)}`);
       return false;
    }

    const results = await Promise.all(group.conditions.map(cond => {
        if (cond.operator && cond.conditions) {
            return evaluateGroup(cond);
        }
        return evaluate(cond);
    }));

    if (group.operator === 'AND') {
      const andResult = results.every(r => r === true);
      logger.debug(`[Engine][Trigger] evaluateGroup AND: результаты [${results.join(', ')}] -> ${andResult}`);
      return andResult;
    } else if (group.operator === 'OR') {
      const orResult = results.some(r => r === true);
      logger.debug(`[Engine][Trigger] evaluateGroup OR: результаты [${results.join(', ')}] -> ${orResult}`);
      return orResult;
    } else {
      logger.warn(`[Engine][Trigger] Неизвестный логический оператор: ${group.operator}`);
      return false;
    }
  };

  const finalResult = await evaluateGroup(conditions);
  // --- ЛОГ: Конечный результат оценки триггеров ---
  logger.debug(`[Engine][Trigger] Итоговый результат для сценария ID=${scenario.id}: ${finalResult}`);
  return finalResult;
};


/**
 * Выполняет последовательность действий сценария.
 * @param {Scenario} scenario - Экземпляр модели Scenario.
 */
const executeActionSequence = async (scenario) => {
  // --- ЛОГ: Начало выполнения ---
  logger.info(`[Engine][Action] Начало выполнения сценария ID=${scenario.id}, Name=${scenario.name}. Шаг ${scenario.current_action_index || 0}.`);
  await scenario.update({ execution_status: 'running', error_message: null, current_action_index: scenario.current_action_index || 0 });

  const actions = scenario.action_sequence;
  const startIndex = scenario.current_action_index || 0;

  for (let i = startIndex; i < actions.length; i++) {
    const action = actions[i];
     // --- ЛОГ: Выполнение действия ---
     logger.info(`[Engine][Action] Сценарий ${scenario.id}: Выполнение действия ${i + 1}/${actions.length}: ${JSON.stringify(action)}`);
     await scenario.update({ current_action_index: i });

    try {
      if (action.type === 'command') {
        await sendCommand({
          device_id: action.device_id,
          command_type: action.command_type,
          parameters: action.parameters || {},
        });
        // --- ЛОГ: Команда отправлена ---
        logger.info(`[Engine][Action] Сценарий ${scenario.id}: Команда ${action.command_type} отправлена устройству ${action.device_id}`);

      } else if (action.type === 'delay') {
        const delaySeconds = action.duration_seconds;
        if (delaySeconds > 0) {
          const resumeTime = new Date(Date.now() + delaySeconds * 1000);
          await scenario.update({
            execution_status: 'delayed',
            resume_at: resumeTime,
            current_action_index: i + 1 // Устанавливаем индекс СЛЕДУЮЩЕГО действия
          });
           // --- ЛОГ: Задержка установлена ---
           logger.info(`[Engine][Action] Сценарий ${scenario.id}: Установлена задержка на ${delaySeconds} сек. Возобновление в ${resumeTime.toISOString()}.`);
          return; // Прерываем выполнение текущего цикла
        } else {
           logger.warn(`[Engine][Action] Сценарий ${scenario.id}: Нулевая задержка, пропуск.`);
        }
      } else {
        logger.warn(`[Engine][Action] Сценарий ${scenario.id}: Неизвестный тип действия: ${action.type}`);
      }
      await new Promise(resolve => setTimeout(resolve, 200));

    } catch (error) {
      // --- ЛОГ: Ошибка выполнения действия ---
      logger.error(`[Engine][Action] Сценарий ${scenario.id}: Ошибка при выполнении действия ${i + 1}: ${error.message}`);
      await scenario.update({
        execution_status: 'failed',
        error_message: `Ошибка на шаге ${i + 1} (${action.type}): ${error.message}`,
        resume_at: null,
      });
      return;
    }
  }

  // --- ЛОГ: Сценарий завершен ---
  logger.info(`[Engine][Action] Сценарий ID=${scenario.id} успешно завершен.`);
  await scenario.update({
    execution_status: 'idle',
    last_executed_at: new Date(),
    current_action_index: 0,
    resume_at: null,
    error_message: null,
  });
};


/**
 * Основной цикл движка сценариев.
 */
const runCycle = async () => {
  logger.debug('[Engine][Cycle] Запуск цикла проверки сценариев...'); // Используем debug
  const now = new Date();
  let activeScenarios = [];

  try {
    activeScenarios = await Scenario.findAll({
      where: { is_active: true },
    });
    logger.debug(`[Engine][Cycle] Найдено активных сценариев: ${activeScenarios.length}`); // Используем debug

    for (const scenario of activeScenarios) {
      // --- ЛОГ: Проверка сценария ---
      logger.debug(`[Engine][Cycle] Проверка сценария ID=${scenario.id}, Status=${scenario.execution_status}`);

      if (scenario.execution_status === 'delayed' && scenario.resume_at && now >= new Date(scenario.resume_at)) {
         // --- ЛОГ: Возобновление ---
         logger.info(`[Engine][Cycle] Возобновление отложенного сценария ID=${scenario.id}`);
        await scenario.update({ resume_at: null });
        // Используем setTimeout чтобы не блокировать цикл на время выполнения действий
        setTimeout(() => executeActionSequence(scenario).catch(err => logger.error(`Ошибка при асинхронном возобновлении сценария ${scenario.id}: ${err.message}`)), 0);
        continue;
      }

      if (scenario.execution_status === 'running' || scenario.execution_status === 'triggered' || scenario.execution_status === 'delayed') {
        logger.debug(`[Engine][Cycle] Сценарий ${scenario.id} уже выполняется или ожидает, пропуск.`); // Используем debug
        continue;
      }

      if (scenario.execution_status === 'idle' || scenario.execution_status === 'failed') {
        const triggersMet = await evaluateTriggers(scenario);

        if (triggersMet) {
           // --- ЛОГ: Триггеры сработали ---
           logger.info(`[Engine][Cycle] Триггеры для сценария ID=${scenario.id} выполнены.`);
          await scenario.update({
             last_triggered_at: now,
             execution_status: 'triggered',
             current_action_index: 0,
             error_message: null,
             resume_at: null
          });
           // Используем setTimeout чтобы не блокировать цикл
          setTimeout(() => executeActionSequence(scenario).catch(err => logger.error(`Ошибка при асинхронном запуске сценария ${scenario.id}: ${err.message}`)), 0);
        } else {
           logger.debug(`[Engine][Cycle] Триггеры для сценария ${scenario.id} не выполнены.`); // Используем debug
        }
      }
    }

  } catch (error) {
    logger.error(`[Engine][Cycle] Критическая ошибка в цикле движка: ${error.message}`, error.stack);
  } finally {
    logger.debug('[Engine][Cycle] Цикл проверки сценариев завершен.'); // Используем debug
  }
};

/**
 * Запускает движок сценариев.
 */
const startEngine = () => {
  if (engineIntervalId) {
    logger.warn('[Engine] Движок сценариев уже запущен.');
    return;
  }
  logger.info(`[Engine] Запуск движка сценариев с интервалом ${ENGINE_INTERVAL_MS} мс.`);
  runCycle().catch(err => logger.error(`[Engine] Ошибка в первом запуске runCycle: ${err.message}`));
  engineIntervalId = setInterval(runCycle, ENGINE_INTERVAL_MS);
};

/**
 * Останавливает движок сценариев.
 */
const stopEngine = () => {
  if (engineIntervalId) {
    clearInterval(engineIntervalId);
    engineIntervalId = null;
    logger.info('[Engine] Движок сценариев остановлен.');
  } else {
    logger.warn('[Engine] Движок сценариев не был запущен.');
  }
};

module.exports = {
  startEngine,
  stopEngine,
  runCycle,
  evaluateTriggers,
  executeActionSequence,
  getLatestDeviceData
};