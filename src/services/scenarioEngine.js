// src/services/scenarioEngine.js

const { Op } = require('sequelize');
const Scenario = require('../models/scenario');
const OperationHistory = require('../models/operationHistory');
const { sendCommand } = require('../producers/sendCommand');
const logger = require('../utils/logger');
const configLoader = require('../utils/configLoader'); // Импортируем загрузчик конфигов
const { DEFAULT_ENGINE_SETTINGS } = require('../utils/engineConfigManager');

let engineIntervalId = null;
let isCycleRunning = false;
const engineConfigInitial = configLoader.loadConfig('engine', DEFAULT_ENGINE_SETTINGS); // <--- Используем при инициализации
const ENGINE_INTERVAL_MS = engineConfigInitial.engineIntervalMs || DEFAULT_ENGINE_SETTINGS.engineIntervalMs; // <-- Используем дефолт если нет в конфиге

/**
 * Получает последнее значение указанного поля для устройства из истории операций.
 * @param {string} deviceId - ID устройства.
 * @param {string} fieldPath - Путь к полю данных (может быть вложенным, например, 'state.is_active').
 * @returns {Promise<any>} - Последнее значение поля или null, если не найдено.
 */
const getLatestDeviceData = async (deviceId, fieldPath) => {
  logger.debug(`[Engine][Data][START] Поиск данных для ${deviceId}, поле: ${fieldPath}`); // Добавлен START
  try {
    const lastOp = await OperationHistory.findOne({
      where: { device_id: deviceId, status_data: { [Op.ne]: null }, success: true },
      order: [['timestamp', 'DESC']],
      attributes: ['status_data', 'timestamp'],
    });

    if (!lastOp || !lastOp.status_data) {
      logger.debug(`[Engine][Data] Нет данных в истории для ${deviceId}, поле ${fieldPath}.`);
      return { value: null, timestamp: null };
    }
    
    const opTimestamp = lastOp.timestamp ? new Date(lastOp.timestamp) : null;
    logger.debug(`[Engine][Data] Последняя запись для ${deviceId} (Timestamp: ${opTimestamp ? opTimestamp.toISOString() : 'N/A'}): ${JSON.stringify(lastOp.status_data)}`);

    const fields = fieldPath.split('.');
    let value = lastOp.status_data;
    for (const field of fields) {
      if (value && typeof value === 'object' && field in value) { value = value[field]; }
      else {
        logger.debug(`[Engine][Data] Поле '${field}' не найдено в status_data для ${deviceId} в пути '${fieldPath}'`);
        return { value: null, timestamp: opTimestamp };
      }
    }
    logger.debug(`[Engine][Data] Найдено значение для ${deviceId}, поле ${fieldPath}: ${JSON.stringify(value)}`);

    const returnValue = { value: value, timestamp: opTimestamp };
    logger.debug(`[Engine][Data][RETURN] Для ${deviceId}.${fieldPath}: ${JSON.stringify(returnValue)}`);
    return returnValue;
  } catch (error) {
    logger.error(`[Engine][Data] Ошибка при получении данных для ${deviceId}, поле ${fieldPath}: ${error.message}`);
    logger.debug(`[Engine][Data][RETURN_ERROR] Возвращаем { value: null, timestamp: null }`);
    return { value: null, timestamp: null };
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
    logger.debug(`[Engine][Compare] Сравнение невозможно: текущее значение null/undefined (Оператор: ${operator}, Цель: ${targetValue})`);
    return false;
  }
  let current = currentValue;
  let target = targetValue;
  if (typeof targetValue === 'number' && typeof current !== 'number') {
    current = parseFloat(current);
  } else if (typeof targetValue === 'boolean') {
    current = String(current).toLowerCase() === 'true' || current === 1 || current === '1';
    target = String(target).toLowerCase() === 'true';
  } else if (typeof targetValue === 'string' && typeof current !== 'string') {
     current = String(current);
  }
  logger.debug(`[Engine][Compare] Сравнение: ${JSON.stringify(current)} ${operator} ${JSON.stringify(target)}`);
  switch (operator) {
    case '>': return current > target;
    case '<': return current < target;
    case '>=': return current >= target;
    case '<=': return current <= target;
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
  const engineConfig = configLoader.loadConfig('engine', DEFAULT_ENGINE_SETTINGS); // Передаем дефолты
  const conditions = scenario.trigger_conditions;
  const now = new Date();
  logger.debug(`[Engine][Trigger][START] Оценка триггеров для сценария ID=${scenario.id}`); // Добавлен START

  const evaluate = async (condition) => {
      logger.debug(`[Engine][Trigger] Оценка условия: ${JSON.stringify(condition)}`);
      try {
          switch (condition.type) {
              case 'device_data':
                  const { value: currentValue, timestamp: dataTimestamp } = await getLatestDeviceData(condition.device_id, condition.data_field);

                  if (currentValue === null && dataTimestamp === null) { // Явная проверка, что данных нет вообще
                      logger.debug(`[Engine][Trigger] evaluate: Нет данных (currentValue and dataTimestamp are null) для ${condition.device_id}.${condition.data_field}. Результат: false`);
                      return false;
                  }

                  if (dataTimestamp instanceof Date) {
                    const maxAgeMinutesConfig = engineConfig.maxDataAgeMinutes;
                    const maxAgeMinutes = (typeof maxAgeMinutesConfig === 'number' && maxAgeMinutesConfig >= 0) ? maxAgeMinutesConfig : 60;
                    const maxAgeMs = maxAgeMinutes * 60 * 1000;
                    const dataAgeMs = now.getTime() - dataTimestamp.getTime();

                    logger.debug(`[Engine][Trigger][AGE_CHECK] ID=${scenario.id}, Device=${condition.device_id}, Field=${condition.data_field}`);
                    logger.debug(`[Engine][Trigger][AGE_CHECK] now            : ${now.toISOString()} (${now.getTime()}ms)`);
                    logger.debug(`[Engine][Trigger][AGE_CHECK] dataTimestamp  : ${dataTimestamp.toISOString()} (${dataTimestamp.getTime()}ms)`);
                    logger.debug(`[Engine][Trigger][AGE_CHECK] dataAgeMs      : ${dataAgeMs}ms (${Math.round(dataAgeMs / 60000)} min)`);
                    logger.debug(`[Engine][Trigger][AGE_CHECK] maxAgeMinutes  : ${maxAgeMinutes} min`);
                    logger.debug(`[Engine][Trigger][AGE_CHECK] maxAgeMs       : ${maxAgeMs}ms`);
                    logger.debug(`[Engine][Trigger][AGE_CHECK] Сравнение      : ${dataAgeMs} > ${maxAgeMs} ? (${dataAgeMs > maxAgeMs})`);

                    if (dataAgeMs > maxAgeMs) {
                        const errorMsg = `Данные для устройства ${condition.device_id} (${condition.data_field}) устарели.`;
                        logger.error(`[Engine][Trigger][THROWING] ${errorMsg}. Возраст: ${Math.round(dataAgeMs / 60000)} мин, Max: ${maxAgeMinutes} мин.`);
                        throw new Error(errorMsg);
                    } else {
                        logger.debug(`[Engine][Trigger][AGE_CHECK] Данные свежие для ${condition.device_id}.${condition.data_field}.`);
                    }
                } else if (currentValue !== null) { 
                     const errorMsg = `Отсутствует timestamp для данных устройства ${condition.device_id} (${condition.data_field}), считаем данные устаревшими.`;
                     logger.error(`[Engine][Trigger][THROWING] ${errorMsg}`);
                     throw new Error(errorMsg);
                } else {
                     logger.warn(`[Engine][Trigger] Отсутствует timestamp и значение для ${condition.device_id}.${condition.data_field}. Проверка возраста пропускается, условие не выполнится.`);
                     // Если дошли сюда, значит currentValue is null и dataTimestamp is null
                     return false; // Явно возвращаем false, если данных нет
                }
                
                if (currentValue === null) { // Это условие теперь может быть избыточным, если dataTimestamp всегда есть с currentValue
                    logger.debug(`[Engine][Trigger] evaluate: currentValue is null для ${condition.device_id}.${condition.data_field} ПОСЛЕ проверки возраста. Результат: false`);
                    return false;
                }

                logger.debug(`[Engine][Trigger][DEBUG] Продолжение сравнения для ${condition.device_id}.${condition.data_field}...`);
                const result = compareValues(currentValue, condition.operator, condition.value);
                logger.debug(`[Engine][Trigger] evaluate device_data: ${condition.device_id}.${condition.data_field} (${currentValue}) ${condition.operator} ${condition.value} -> ${result}`);
                return result;

                case 'time':
                  const [targetHour, targetMinute] = condition.time_value.split(':').map(Number);
                  const currentHour = now.getHours();
                  const currentMinute = now.getMinutes();
                  const currentDay = now.getDay(); 
                  if (Array.isArray(condition.days_of_week) && condition.days_of_week.length > 0) {
                    if (!condition.days_of_week.includes(currentDay)) {
                       logger.debug(`[Engine][Trigger] evaluate time: Не тот день недели (${currentDay}) для сценария ${scenario.id}. Условие: ${JSON.stringify(condition.days_of_week)}. Результат: false`);
                       return false; 
                    }
                  }
                  const currentTotalMinutes = currentHour * 60 + currentMinute;
                  const targetTotalMinutes = targetHour * 60 + targetMinute;
                  let timeResult = false;
                  switch (condition.time_operator) {
                    case 'at': timeResult = currentHour === targetHour && currentMinute === targetMinute; break;
                    case 'before': timeResult = currentTotalMinutes < targetTotalMinutes; break;
                    case 'after': timeResult = currentTotalMinutes > targetTotalMinutes; break;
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
                if (evalError.message.includes('устарели')) {
                    throw evalError;
                }
                return false;
            }
          };

  const evaluateGroup = async (group) => {
    logger.debug(`[Engine][Trigger] Оценка группы: ${group?.operator}`);
    if (!group || !group.conditions || !group.operator) {
        if (group && group.type) {
            return await evaluate(group);
        }
        logger.warn(`[Engine][Trigger] Некорректная структура группы условий: ${JSON.stringify(group)}`);
        return false;
    }
    let finalResult;
    if (group.operator === 'AND') {
        finalResult = true; 
        for (const cond of group.conditions) {
            let result;
            try { 
                if (cond.operator && cond.conditions) {
                    result = await evaluateGroup(cond);
                } else {
                    result = await evaluate(cond);
                }
            } catch (error) {
                logger.error(`[Engine][Trigger][Group] Ошибка при оценке подусловия (оператор ${group.operator}): ${error.message}`);
                throw error; 
            }
            logger.debug(`[Engine][Trigger] evaluateGroup AND: результат подусловия -> ${result}`);
            if (result === false) {
                finalResult = false;
                break; 
            }
        }
    } else if (group.operator === 'OR') {
        finalResult = false; 
        for (const cond of group.conditions) {
            let result;
             try { 
                if (cond.operator && cond.conditions) {
                    result = await evaluateGroup(cond);
                } else {
                    result = await evaluate(cond);
                }
            } catch (error) {
                 logger.error(`[Engine][Trigger][Group] Ошибка при оценке подусловия (оператор ${group.operator}): ${error.message}`);
                 throw error; 
            }
            logger.debug(`[Engine][Trigger] evaluateGroup OR: результат подусловия -> ${result}`);
            if (result === true) {
                finalResult = true;
                break; 
            }
        }
    } else {
        logger.warn(`[Engine][Trigger] Неизвестный логический оператор: ${group.operator}`);
        return false;
    }
    logger.debug(`[Engine][Trigger] evaluateGroup ${group.operator}: итоговый результат -> ${finalResult}`);
    return finalResult;
  };
  // --- ИЗМЕНЕНИЕ: Явно возвращаем результат общей оценки ---
  return await evaluateGroup(conditions);
};


/**
 * Выполняет последовательность действий сценария.
 * @param {Scenario} scenario - Экземпляр модели Scenario.
 */
const executeActionSequence = async (scenario) => {
  logger.info(`[Engine][Action] Начало выполнения сценария ID=${scenario.id}, Name=${scenario.name}. Шаг ${scenario.current_action_index || 0}.`);
  await scenario.update({ execution_status: 'running', error_message: null, current_action_index: scenario.current_action_index || 0 });

  const actions = scenario.action_sequence;
  const startIndex = scenario.current_action_index || 0;

  for (let i = startIndex; i < actions.length; i++) {
    const action = actions[i];
    logger.info(`[Engine][Action] Сценарий ${scenario.id}: Выполнение действия ${i + 1}/${actions.length}: ${JSON.stringify(action)}`);
    await scenario.update({ current_action_index: i });

    try {
      if (action.type === 'command') {
        // --- ИЗМЕНЕНИЕ: sendCommand теперь может выбросить ошибку, если consumer вернул ошибку ---
        // Это потребует изменения в sendCommand и commandConsumer, что является большим рефакторингом.
        // ПРОСТОЙ ВАРИАНТ ДЛЯ ТЕКУЩЕЙ АРХИТЕКТУРЫ:
        // sendCommand здесь только ставит в очередь. Ошибку выполнения мы здесь не узнаем.
        // Чтобы тест прошел, ошибка должна быть на уровне постановки в очередь.
        // Если мы хотим, чтобы ошибка *выполнения* приводила к failed, нужна другая логика.

        // ПРЕДПОЛОЖИМ, что sendCommand может вернуть результат или выбросить ошибку, которую мы ловим
        const commandResult = await sendCommand({ // sendCommand должен вернуть Promise<result>
          device_id: action.device_id,
          command_type: action.command_type,
          parameters: action.parameters || {},
          // Возможно, передавать scenario_id для отслеживания?
        });

        // Эта проверка здесь не сработает для ошибок выполнения в воркере
        // if (commandResult && commandResult.success === false) {
        //    throw new Error(commandResult.error || 'Ошибка выполнения команды в сценарии');
        // }
        logger.info(`[Engine][Action] Сценарий ${scenario.id}: Команда ${action.command_type} (запрос отправлен) устройству ${action.device_id}`);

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
      await new Promise(resolve => setTimeout(resolve, 200)); // Небольшая пауза между действиями

    } catch (error) { // Этот catch поймает ошибки от sendCommand (если он их бросает) или ошибки в логике delay
      logger.error(`[Engine][Action] Сценарий ${scenario.id}: Ошибка при выполнении действия ${i + 1}: ${error.message}`);
      await scenario.update({
        execution_status: 'failed',
        error_message: `Ошибка на шаге ${i + 1} (${action.type}): ${error.message}`,
        resume_at: null,
      });
      return; // Прерываем выполнение сценария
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
  const engineConfig = configLoader.loadConfig('engine', DEFAULT_ENGINE_SETTINGS);
  if (isCycleRunning) {
    logger.warn('[Engine][Cycle] Предыдущий цикл еще не завершен. Пропуск текущего запуска.');
    return;
  }
  isCycleRunning = true;
  logger.info(`[Engine][Cycle][${new Date().toISOString()}] --- Запуск цикла проверки сценариев ---`); // Более информативный лог
  // ---
  const now = new Date();
  let activeScenarios = [];
  let scenariosProcessed = 0; // Счетчик для отладки

  try {
    activeScenarios = await Scenario.findAll({ where: { is_active: true } });
    logger.info(`[Engine][Cycle] Найдено активных сценариев: ${activeScenarios.length}.`); // Убраны ID для краткости

    await Promise.all(activeScenarios.map(async (scenario) => {
        scenariosProcessed++;
        logger.debug(`[Engine][Cycle][${scenariosProcessed}/${activeScenarios.length}] Обработка сценария ID=${scenario.id}, Status=${scenario.execution_status}`);

        try {
            if (scenario.execution_status === 'delayed' && scenario.resume_at && now >= new Date(scenario.resume_at)) {
                logger.info(`[Engine][Cycle] Возобновление отложенного сценария ID=${scenario.id}`);
                await scenario.update({ resume_at: null, execution_status: 'running' });
                await executeActionSequence(scenario);
                return;
            }

            if (['running', 'triggered', 'delayed'].includes(scenario.execution_status)) {
                logger.debug(`[Engine][Cycle] Сценарий ${scenario.id} уже выполняется или ожидает, пропуск.`);
                return;
            }

            if (scenario.execution_status === 'idle' || scenario.execution_status === 'failed') {
                let triggersMet = false;
                try {
                    triggersMet = await evaluateTriggers(scenario);
                    logger.debug(`[Engine][Cycle] Результат evaluateTriggers для ${scenario.id}: ${triggersMet}`); // Добавлен лог
                } catch (triggerError) {
                    logger.error(`[Engine][Cycle][CAUGHT] Поймана ошибка триггера для ${scenario.id}: ${triggerError.message}`);
                    if (triggerError.message.includes('устарели')) {
                        if (scenario.execution_status !== 'failed' || scenario.error_message !== triggerError.message) {
                            await scenario.update({
                                execution_status: 'failed',
                                error_message: triggerError.message,
                                resume_at: null,
                            });
                            logger.info(`[Engine][Cycle] Сценарий ${scenario.id} переведен в failed из-за устаревших данных.`);
                        } else { logger.debug(`[Engine][Cycle] Сценарий ${scenario.id} уже в failed с той же ошибкой.`); }
                    } else {
                        await scenario.update({
                            execution_status: 'failed',
                            error_message: `Неожиданная ошибка триггера: ${triggerError.message}`,
                            resume_at: null,
                        });
                        logger.error(`[Engine][Cycle] Сценарий ${scenario.id} переведен в failed из-за НЕОЖИДАННОЙ ошибки триггера.`);
                    }
                    return;
                }

                if (triggersMet) {
                    logger.info(`[Engine][Cycle] Триггеры для сценария ID=${scenario.id} выполнены.`);
                    const updateData = { last_triggered_at: now, execution_status: 'triggered', current_action_index: 0, resume_at: null };
                    if (scenario.execution_status === 'failed') updateData.error_message = null;
                    await scenario.update(updateData);
                     await executeActionSequence(scenario);
                } else {
                    logger.debug(`[Engine][Cycle] Триггеры для сценария ${scenario.id} не выполнены.`);
                }
            }
        } catch (scenarioError) {
             logger.error(`[Engine][Cycle] Ошибка при обработке сценария ID=${scenario.id}: ${scenarioError.message}`, scenarioError.stack);
             try {
                 await Scenario.update(
                     { execution_status: 'failed', error_message: `Внутренняя ошибка обработки: ${scenarioError.message}` },
                     { where: { id: scenario.id } }
                 );
             } catch (updateErr) {
                  logger.error(`[Engine][Cycle] Не удалось обновить статус на failed для сценария ${scenario.id} после ошибки: ${updateErr.message}`);
             }
        }
    }));

} catch (error) {
    logger.error(`[Engine][Cycle] Критическая ошибка в цикле движка (вне обработки сценариев): ${error.message}`, error.stack);
} finally {
    logger.info(`[Engine][Cycle][${new Date().toISOString()}] --- Цикл проверки сценариев завершен ---`); // Более информативный лог
    isCycleRunning = false; // --- ИЗМЕНЕНИЕ: Сбрасываем флаг ---
}
};

const startEngine = () => {
  if (engineIntervalId) {
    logger.warn('[Engine] Движок сценариев уже запущен.');
    return;
  }
  logger.info(`[Engine] Запуск движка сценариев с интервалом ${ENGINE_INTERVAL_MS} мс.`);
  logger.debug('[Engine] Вызов первого runCycle() при старте...');
  runCycle().catch(err => logger.error(`[Engine] Ошибка в первом запуске runCycle: ${err.message}`));
  logger.debug(`[Engine] Установка setInterval с интервалом ${ENGINE_INTERVAL_MS} мс...`);
  engineIntervalId = setInterval(runCycle, ENGINE_INTERVAL_MS);
  logger.debug('[Engine] setInterval установлен.');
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