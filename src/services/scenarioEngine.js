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
  try {
    const lastOp = await OperationHistory.findOne({
      where: {
        device_id: deviceId,
        status_data: { [Op.ne]: null }, // Убедимся, что status_data не null
        success: true, // Ищем только успешные операции со статусом
      },
      order: [['timestamp', 'DESC']],
      attributes: ['status_data', 'timestamp'], // Получаем только нужные поля
    });

    if (!lastOp || !lastOp.status_data) {
      // logger.debug(`[Engine] Нет данных в истории для устройства ${deviceId}`);
      return null;
    }

    // logger.debug(`[Engine] Последняя запись для ${deviceId} (${lastOp.timestamp}): ${JSON.stringify(lastOp.status_data)}`);

    // Доступ к вложенным полям
    const fields = fieldPath.split('.');
    let value = lastOp.status_data;

    for (const field of fields) {
      if (value && typeof value === 'object' && field in value) {
        value = value[field];
      } else {
        // logger.debug(`[Engine] Поле '${field}' не найдено в status_data для ${deviceId} в пути '${fieldPath}'`);
        return null; // Поле или промежуточный объект не найден
      }
    }

    // logger.debug(`[Engine] Найдено значение для ${deviceId}, поле ${fieldPath}: ${value}`);
    return value;
  } catch (error) {
    logger.error(`[Engine] Ошибка при получении данных для ${deviceId}, поле ${fieldPath}: ${error.message}`);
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
    return false; // Не можем сравнить, если нет текущего значения
  }

  // Приведение типов для сравнения (особенно для числовых и булевых значений)
  let current = currentValue;
  let target = targetValue;

  if (typeof targetValue === 'number') {
    current = parseFloat(current);
  } else if (typeof targetValue === 'boolean') {
    current = String(current).toLowerCase() === 'true' || current === 1 || current === '1';
  } else if (typeof targetValue === 'string' && typeof current !== 'string') {
     current = String(current); // Приводим к строке для сравнения со строкой
  }


  switch (operator) {
    case '>': return current > target;
    case '<': return current < target;
    case '>=': return current >= target;
    case '<=': return current <= target;
    case '==': return current == target; // Используем нестрогое сравнение для гибкости типов
    case '!=': return current != target; // Используем нестрогое сравнение
    default:
      logger.warn(`[Engine] Неизвестный оператор сравнения: ${operator}`);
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

  const evaluate = async (condition) => {
    try {
      switch (condition.type) {
        case 'device_data':
          const currentValue = await getLatestDeviceData(condition.device_id, condition.data_field);
          if (currentValue === null) {
             logger.debug(`[Engine] evaluate: Нет данных для ${condition.device_id}.${condition.data_field}`);
             return false; // Нет данных - условие не выполнено
          }
          const result = compareValues(currentValue, condition.operator, condition.value);
          logger.debug(`[Engine] evaluate device_data: ${condition.device_id}.${condition.data_field} (${currentValue}) ${condition.operator} ${condition.value} -> ${result}`);
          return result;

        case 'time':
          const [targetHour, targetMinute] = condition.time_value.split(':').map(Number);
          const currentHour = now.getHours();
          const currentMinute = now.getMinutes();
          const currentTotalMinutes = currentHour * 60 + currentMinute;
          const targetTotalMinutes = targetHour * 60 + targetMinute;

          // Проверка дней недели
          if (Array.isArray(condition.days_of_week) && condition.days_of_week.length > 0) {
            const currentDay = now.getDay(); // 0 = Воскресенье, ..., 6 = Суббота
            if (!condition.days_of_week.includes(currentDay)) {
               logger.debug(`[Engine] evaluate time: Не тот день недели (${currentDay}) для сценария ${scenario.id}`);
               return false; // Не тот день недели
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
          logger.debug(`[Engine] evaluate time: ${condition.time_value} (${condition.time_operator}), сейчас ${currentHour}:${currentMinute} -> ${timeResult}`);
          return timeResult;

        case 'interval':
          if (!scenario.last_triggered_at) {
             logger.debug(`[Engine] evaluate interval: Первый запуск для сценария ${scenario.id}`);
            return true; // Первый запуск после активации/создания
          }
          const intervalMs = condition.interval_minutes * 60 * 1000;
          const timeSinceLastTrigger = now.getTime() - new Date(scenario.last_triggered_at).getTime();
          const intervalResult = timeSinceLastTrigger >= intervalMs;
           logger.debug(`[Engine] evaluate interval: ${condition.interval_minutes} мин. Прошло ${Math.round(timeSinceLastTrigger/60000)} мин. -> ${intervalResult}`);
          return intervalResult;

        default:
          logger.warn(`[Engine] Неизвестный тип условия: ${condition.type}`);
          return false;
      }
    } catch (evalError) {
      logger.error(`[Engine] Ошибка при оценке условия ${JSON.stringify(condition)}: ${evalError.message}`);
      return false; // Считаем условие невыполненным при ошибке
    }
  };

  // Рекурсивная оценка для AND/OR
  const evaluateGroup = async (group) => {
    if (!group || !group.conditions || !group.operator) {
       // Если это одиночное условие без группы
       if (group && group.type) {
         return await evaluate(group);
       }
       logger.warn(`[Engine] Некорректная структура группы условий: ${JSON.stringify(group)}`);
       return false;
    }

    const results = await Promise.all(group.conditions.map(cond => {
        // Если условие само является группой (вложенность)
        if (cond.operator && cond.conditions) {
            return evaluateGroup(cond);
        }
        // Иначе это простое условие
        return evaluate(cond);
    }));

    if (group.operator === 'AND') {
      const andResult = results.every(r => r === true);
      logger.debug(`[Engine] evaluateGroup AND: результаты [${results.join(', ')}] -> ${andResult}`);
      return andResult;
    } else if (group.operator === 'OR') {
      const orResult = results.some(r => r === true);
      logger.debug(`[Engine] evaluateGroup OR: результаты [${results.join(', ')}] -> ${orResult}`);
      return orResult;
    } else {
      logger.warn(`[Engine] Неизвестный логический оператор: ${group.operator}`);
      return false;
    }
  };

  return await evaluateGroup(conditions);
};


/**
 * Выполняет последовательность действий сценария.
 * @param {Scenario} scenario - Экземпляр модели Scenario.
 */
const executeActionSequence = async (scenario) => {
  // Устанавливаем статус 'running' и сбрасываем ошибку
  await scenario.update({ execution_status: 'running', error_message: null, current_action_index: scenario.current_action_index || 0 });
  logger.info(`[Engine] Начало выполнения сценария ID=${scenario.id}, Name=${scenario.name}. Шаг ${scenario.current_action_index}.`);

  const actions = scenario.action_sequence;
  const startIndex = scenario.current_action_index || 0; // Начинаем с текущего индекса

  for (let i = startIndex; i < actions.length; i++) {
    const action = actions[i];
    // Обновляем текущий индекс перед выполнением
    await scenario.update({ current_action_index: i });
    logger.info(`[Engine] Сценарий ${scenario.id}: Выполнение действия ${i + 1}/${actions.length}: ${JSON.stringify(action)}`);

    try {
      if (action.type === 'command') {
        // Отправляем команду
        await sendCommand({
          device_id: action.device_id,
          command_type: action.command_type,
          parameters: action.parameters || {},
          // Можно добавить scenario_id для связи в будущем
        });
        logger.info(`[Engine] Сценарий ${scenario.id}: Команда ${action.command_type} отправлена устройству ${action.device_id}`);
        // Не ждем завершения команды, переходим к следующему действию или задержке
        // Если нужно дождаться, потребуется механизм обратной связи от commandConsumer

      } else if (action.type === 'delay') {
        const delaySeconds = action.duration_seconds;
        if (delaySeconds > 0) {
          const resumeTime = new Date(Date.now() + delaySeconds * 1000);
          await scenario.update({
            execution_status: 'delayed',
            resume_at: resumeTime,
            current_action_index: i + 1 // Устанавливаем индекс СЛЕДУЮЩЕГО действия
          });
          logger.info(`[Engine] Сценарий ${scenario.id}: Установлена задержка на ${delaySeconds} сек. Возобновление в ${resumeTime.toISOString()}.`);
          return; // Прерываем выполнение текущего цикла для этого сценария
        } else {
           logger.warn(`[Engine] Сценарий ${scenario.id}: Нулевая задержка, пропуск.`);
        }
      } else {
        logger.warn(`[Engine] Сценарий ${scenario.id}: Неизвестный тип действия: ${action.type}`);
      }
      // Небольшая пауза между шагами, чтобы не перегружать RabbitMQ
      await new Promise(resolve => setTimeout(resolve, 200));

    } catch (error) {
      logger.error(`[Engine] Сценарий ${scenario.id}: Ошибка при выполнении действия ${i}: ${error.message}`);
      await scenario.update({
        execution_status: 'failed',
        error_message: `Ошибка на шаге ${i + 1} (${action.type}): ${error.message}`,
        resume_at: null, // Сбрасываем время возобновления
      });
      return; // Прерываем выполнение сценария при ошибке
    }
  }

  // Если все действия выполнены успешно
  await scenario.update({
    execution_status: 'idle',
    last_executed_at: new Date(),
    current_action_index: 0, // Сбрасываем индекс
    resume_at: null,
    error_message: null,
  });
  logger.info(`[Engine] Сценарий ID=${scenario.id} успешно завершен.`);
};


/**
 * Основной цикл движка сценариев.
 */
const runCycle = async () => {
  // logger.debug('[Engine] Запуск цикла проверки сценариев...');
  const now = new Date();
  let activeScenarios = [];

  try {
    // 1. Найти активные сценарии
    activeScenarios = await Scenario.findAll({
      where: { is_active: true },
    });
    // logger.debug(`[Engine] Найдено активных сценариев: ${activeScenarios.length}`);

    for (const scenario of activeScenarios) {
      // logger.debug(`[Engine] Проверка сценария ID=${scenario.id}, Status=${scenario.execution_status}`);

      // 2. Обработка отложенных сценариев
      if (scenario.execution_status === 'delayed' && scenario.resume_at && now >= new Date(scenario.resume_at)) {
        logger.info(`[Engine] Возобновление отложенного сценария ID=${scenario.id}`);
        await scenario.update({ resume_at: null }); // Очищаем время возобновления
        await executeActionSequence(scenario); // Возобновляем с сохраненного индекса
        continue; // Переходим к следующему сценарию
      }

      // 3. Пропускаем уже запущенные или отложенные (которые еще не пора возобновлять)
      if (scenario.execution_status === 'running' || scenario.execution_status === 'triggered' || scenario.execution_status === 'delayed') {
        // logger.debug(`[Engine] Сценарий ${scenario.id} уже выполняется или ожидает, пропуск.`);
        continue;
      }

      // 4. Оценка триггеров для сценариев в статусе idle или failed
      if (scenario.execution_status === 'idle' || scenario.execution_status === 'failed') {
        const triggersMet = await evaluateTriggers(scenario);

        if (triggersMet) {
          logger.info(`[Engine] Триггеры для сценария ID=${scenario.id} выполнены.`);
          // Обновляем время срабатывания и начинаем выполнение
          await scenario.update({
             last_triggered_at: now,
             execution_status: 'triggered', // Ставим 'triggered' перед началом
             current_action_index: 0, // Начинаем с начала
             error_message: null, // Сбрасываем старую ошибку, если была
             resume_at: null
          });
          await executeActionSequence(scenario); // Запускаем последовательность
        } else {
           // logger.debug(`[Engine] Триггеры для сценария ${scenario.id} не выполнены.`);
        }
      }
    }

  } catch (error) {
    logger.error(`[Engine] Критическая ошибка в цикле движка: ${error.message}`, error.stack);
    // Здесь можно добавить логику перезапуска или оповещения
  } finally {
    // logger.debug('[Engine] Цикл проверки сценариев завершен.');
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
  // Запускаем первый цикл немедленно, затем по интервалу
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
  // Экспортируем для возможных тестов или внешнего вызова
  runCycle,
  evaluateTriggers,
  executeActionSequence,
  getLatestDeviceData
};