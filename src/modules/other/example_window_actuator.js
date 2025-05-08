// src/modules/other/example_window_actuator.js
const logger = require('../../utils/logger');

// Состояние форточки для имитации
let windowState = {
  positionPercent: 0, // 0 = закрыто, 100 = открыто
  status: 'closed', // 'closed', 'opening', 'open', 'closing', 'stopped'
};
let movementTimeout = null; // Для имитации движения

// --- Вспомогательная функция для имитации задержки ---
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// --- Вспомогательная функция для имитации управления пинами ---
const simulatePinControl = async (pin, action, interfaceType) => {
    if (interfaceType === 'GPIO' && pin !== undefined) {
        logger.info(`[EXAMPLE_WINDOW] Имитация: GPIO ${pin} -> ${action === 'activate' ? 'HIGH' : 'LOW'}`);
        // Здесь был бы реальный код управления GPIO
        await delay(50);
    } else {
        logger.info(`[EXAMPLE_WINDOW] Имитация: Отправка команды ${action} через интерфейс ${interfaceType}`);
        await delay(50);
    }
};

// --- Обработчики команд ---

/**
 * Имитирует команду открытия форточки.
 */
const openWindowHandler = async (device, parameters, interfaceInfo) => {
  const openPin = interfaceInfo.config?.open_pin;
  const closePin = interfaceInfo.config?.close_pin;

  if (windowState.status === 'opening' || windowState.status === 'open') {
    logger.info(`[EXAMPLE_WINDOW] Форточка ${device.id} уже открывается или открыта.`);
    return { ...windowState, message: "Форточка уже открывается или открыта." };
  }

  logger.info(`[EXAMPLE_WINDOW] Открытие форточки ${device.id}...`);
  clearTimeout(movementTimeout); // Остановить предыдущее движение, если было
  windowState.status = 'opening';

  // Имитация активации пина открытия и деактивации пина закрытия
  await simulatePinControl(openPin, 'activate', interfaceInfo.type);
  await simulatePinControl(closePin, 'deactivate', interfaceInfo.type);

  // Имитация времени движения до полного открытия
  const timeToOpen = (100 - windowState.positionPercent) * 100; // Пример: 100мс на процент
  movementTimeout = setTimeout(() => {
    windowState.positionPercent = 100;
    windowState.status = 'open';
    logger.info(`[EXAMPLE_WINDOW] Форточка ${device.id} полностью открыта.`);
     // Имитация деактивации пина открытия после достижения цели
     simulatePinControl(openPin, 'deactivate', interfaceInfo.type);
  }, timeToOpen);

  return { ...windowState, message: "Начато открытие форточки." };
};

/**
 * Имитирует команду закрытия форточки.
 */
const closeWindowHandler = async (device, parameters, interfaceInfo) => {
    const openPin = interfaceInfo.config?.open_pin;
    const closePin = interfaceInfo.config?.close_pin;

    if (windowState.status === 'closing' || windowState.status === 'closed') {
        logger.info(`[EXAMPLE_WINDOW] Форточка ${device.id} уже закрывается или закрыта.`);
        return { ...windowState, message: "Форточка уже закрывается или закрыта." };
    }

    logger.info(`[EXAMPLE_WINDOW] Закрытие форточки ${device.id}...`);
    clearTimeout(movementTimeout);
    windowState.status = 'closing';

    // Имитация активации пина закрытия и деактивации пина открытия
    await simulatePinControl(closePin, 'activate', interfaceInfo.type);
    await simulatePinControl(openPin, 'deactivate', interfaceInfo.type);

    const timeToClose = windowState.positionPercent * 100; // Пример: 100мс на процент
    movementTimeout = setTimeout(() => {
        windowState.positionPercent = 0;
        windowState.status = 'closed';
        logger.info(`[EXAMPLE_WINDOW] Форточка ${device.id} полностью закрыта.`);
         // Имитация деактивации пина закрытия
         simulatePinControl(closePin, 'deactivate', interfaceInfo.type);
    }, timeToClose);

    return { ...windowState, message: "Начато закрытие форточки." };
};

/**
 * Имитирует команду остановки движения форточки.
 */
const stopWindowHandler = async (device, parameters, interfaceInfo) => {
    const openPin = interfaceInfo.config?.open_pin;
    const closePin = interfaceInfo.config?.close_pin;

    if (windowState.status !== 'opening' && windowState.status !== 'closing') {
        logger.info(`[EXAMPLE_WINDOW] Форточка ${device.id} не движется.`);
        return { ...windowState, message: "Форточка не движется." };
    }

    logger.info(`[EXAMPLE_WINDOW] Остановка движения форточки ${device.id}...`);
    clearTimeout(movementTimeout);
    windowState.status = 'stopped';

    // Имитация деактивации обоих пинов
    await simulatePinControl(openPin, 'deactivate', interfaceInfo.type);
    await simulatePinControl(closePin, 'deactivate', interfaceInfo.type);

    // Позиция остается там, где была остановлена (для простоты имитации не вычисляем точно)
    logger.info(`[EXAMPLE_WINDOW] Движение форточки ${device.id} остановлено.`);

    return { ...windowState, message: "Движение форточки остановлено." };
};

/**
 * Имитирует получение статуса форточки.
 */
const getStatusHandler = async (device, parameters, interfaceInfo) => {
    logger.info(`[EXAMPLE_WINDOW] Запрос статуса форточки ${device.id}.`);

    // Имитация получения статуса (например, с датчиков положения или концевиков)
    await delay(50);
    const currentStatus = {
        position_percent: windowState.positionPercent,
        status: windowState.status, // 'closed', 'opening', 'open', 'closing', 'stopped'
        interface_type: interfaceInfo.type,
        last_check: new Date().toISOString()
    };

    logger.info(`[EXAMPLE_WINDOW] Имитация: статус форточки ${device.id} - ${JSON.stringify(currentStatus)}`);
    return currentStatus;
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "[Пример] Имитация управления приводом форточки (тип 'other').",
  dataFields: [
    { name: 'position_percent', type: 'number', description: 'Положение форточки', unit: '%' },
    { name: 'status', type: 'string', description: 'Текущее состояние (closed, opening, open, closing, stopped)' }
  ],
  commands: {
    openWindow: {
      description: "Начинает открытие форточки.",
      parameters: [],
      handler: openWindowHandler
    },
    closeWindow: {
      description: "Начинает закрытие форточки.",
      parameters: [],
      handler: closeWindowHandler
    },
    stopWindow: {
        description: "Останавливает текущее движение форточки.",
        parameters: [],
        handler: stopWindowHandler
    },
    getStatus: {
      description: "Получает имитированный статус форточки (положение, состояние).",
      parameters: [],
      handler: getStatusHandler
    }
  }
};