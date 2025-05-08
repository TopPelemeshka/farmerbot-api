// src/modules/irrigation/example_rs485_pump.js
const logger = require('../../utils/logger');

// Состояние насоса для имитации
let pumpState = {
  isActive: false,
  speedPercent: 0,
  lastCommandTime: null,
};

// --- Вспомогательная функция для имитации задержки ---
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// --- Обработчики команд ---

/**
 * Имитирует отправку команды на включение насоса через RS485.
 */
const turnOnHandler = async (device, parameters, interfaceInfo) => {
  if (interfaceInfo.type !== 'RS485') {
    throw new Error('Модуль example_rs485_pump ожидает RS485 интерфейс');
  }

  const deviceAddress = interfaceInfo.config?.device_address;
  if (deviceAddress === undefined) {
    throw new Error('Не указан адрес устройства (device_address) в конфигурации интерфейса.');
  }
  const adapterPort = interfaceInfo.global_config?.adapter_port; // Глобальная настройка порта адаптера

  logger.info(`[EXAMPLE_RS485_PUMP] Включение насоса ${device.id} (Адрес: ${deviceAddress}) через адаптер ${adapterPort || 'N/A'}.`);

  // Имитация отправки команды (например, запись в регистр Modbus)
  logger.info(`[EXAMPLE_RS485_PUMP] Имитация: Отправка команды ВКЛ на адрес ${deviceAddress}...`);
  await delay(200); // Задержка имитирует время ответа шины

  pumpState.isActive = true;
  pumpState.speedPercent = parameters?.power || 100; // Используем power как скорость, если передано
  pumpState.lastCommandTime = new Date();

  logger.info(`[EXAMPLE_RS485_PUMP] Имитация: Насос ${device.id} включен со скоростью ${pumpState.speedPercent}%.`);

  return {
    success: true,
    state: {
      is_active: pumpState.isActive,
      speed_percent: pumpState.speedPercent
    }
  };
};

/**
 * Имитирует отправку команды на выключение насоса через RS485.
 */
const turnOffHandler = async (device, parameters, interfaceInfo) => {
    if (interfaceInfo.type !== 'RS485') {
        throw new Error('Модуль example_rs485_pump ожидает RS485 интерфейс');
    }
    const deviceAddress = interfaceInfo.config?.device_address;
    if (deviceAddress === undefined) {
        throw new Error('Не указан адрес устройства (device_address) в конфигурации интерфейса.');
    }
    const adapterPort = interfaceInfo.global_config?.adapter_port;

    logger.info(`[EXAMPLE_RS485_PUMP] Выключение насоса ${device.id} (Адрес: ${deviceAddress}) через адаптер ${adapterPort || 'N/A'}.`);

    // Имитация отправки команды
    logger.info(`[EXAMPLE_RS485_PUMP] Имитация: Отправка команды ВЫКЛ на адрес ${deviceAddress}...`);
    await delay(200);

    pumpState.isActive = false;
    pumpState.speedPercent = 0;
    pumpState.lastCommandTime = new Date();

    logger.info(`[EXAMPLE_RS485_PUMP] Имитация: Насос ${device.id} выключен.`);

    return {
        success: true,
        state: {
            is_active: pumpState.isActive,
            speed_percent: pumpState.speedPercent
        }
    };
};

/**
 * Имитирует установку скорости насоса через RS485.
 */
const setSpeedHandler = async (device, parameters, interfaceInfo) => {
    if (interfaceInfo.type !== 'RS485') {
        throw new Error('Модуль example_rs485_pump ожидает RS485 интерфейс');
    }
    const deviceAddress = interfaceInfo.config?.device_address;
    if (deviceAddress === undefined) {
        throw new Error('Не указан адрес устройства (device_address) в конфигурации интерфейса.');
    }
    const adapterPort = interfaceInfo.global_config?.adapter_port;

    const speed = parameters?.speed; // Ожидаем параметр 'speed'
    if (typeof speed !== 'number' || speed < 0 || speed > 100) {
        throw new Error('Параметр "speed" должен быть числом от 0 до 100.');
    }

    logger.info(`[EXAMPLE_RS485_PUMP] Установка скорости ${speed}% для насоса ${device.id} (Адрес: ${deviceAddress}) через адаптер ${adapterPort || 'N/A'}.`);

    // Имитация отправки команды
    logger.info(`[EXAMPLE_RS485_PUMP] Имитация: Отправка команды установки скорости ${speed} на адрес ${deviceAddress}...`);
    await delay(200);

    pumpState.speedPercent = speed;
    pumpState.isActive = speed > 0; // Считаем, что установка скорости > 0 включает насос
    pumpState.lastCommandTime = new Date();

    logger.info(`[EXAMPLE_RS485_PUMP] Имитация: Скорость насоса ${device.id} установлена на ${speed}%.`);

    return {
        success: true,
        state: {
            is_active: pumpState.isActive,
            speed_percent: pumpState.speedPercent
        }
    };
};

/**
 * Имитирует получение статуса насоса через RS485.
 */
const getStatusHandler = async (device, parameters, interfaceInfo) => {
    if (interfaceInfo.type !== 'RS485') {
        throw new Error('Модуль example_rs485_pump ожидает RS485 интерфейс');
    }
    const deviceAddress = interfaceInfo.config?.device_address;
    if (deviceAddress === undefined) {
        throw new Error('Не указан адрес устройства (device_address) в конфигурации интерфейса.');
    }
    const adapterPort = interfaceInfo.global_config?.adapter_port;

    logger.info(`[EXAMPLE_RS485_PUMP] Запрос статуса насоса ${device.id} (Адрес: ${deviceAddress}) через адаптер ${adapterPort || 'N/A'}.`);

    // Имитация чтения регистров Modbus
    logger.info(`[EXAMPLE_RS485_PUMP] Имитация: Чтение статуса с адреса ${deviceAddress}...`);
    await delay(150);

    const status = {
        is_active: pumpState.isActive,
        speed_percent: pumpState.speedPercent,
        // Можно добавить имитацию других параметров (давление, ошибки и т.д.)
        pressure_bar: pumpState.isActive ? parseFloat((Math.random() * 1 + 1.5).toFixed(1)) : 0,
        error_code: pumpState.isActive && Math.random() > 0.95 ? 'E01' : null, // 5% шанс ошибки
        last_command_time: pumpState.lastCommandTime,
        device_address: deviceAddress,
        interface_type: interfaceInfo.type,
    };
    logger.info(`[EXAMPLE_RS485_PUMP] Имитация: статус насоса ${device.id} - ${JSON.stringify(status)}`);
    return status;
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "[Пример] Имитация управления насосом через RS-485.",
  dataFields: [
    { name: 'is_active', type: 'boolean', description: 'Состояние насоса (Вкл/Выкл)' },
    { name: 'speed_percent', type: 'number', description: 'Текущая скорость насоса', unit: '%' },
    { name: 'pressure_bar', type: 'number', description: 'Давление насоса (имитация)', unit: 'bar' },
    { name: 'error_code', type: 'string', description: 'Код ошибки (имитация, null если нет ошибки)' }
    // last_command_time обычно не используется в триггерах
  ],
  commands: {
    turnOn: {
      description: "Включает насос (RS485 - имитация).",
      parameters: [
         { name: "power", type: "number", description: "Скорость насоса в процентах (0-100)", required: false, default: 100 }
      ],
      handler: turnOnHandler
    },
    turnOff: {
      description: "Выключает насос (RS485 - имитация).",
      parameters: [],
      handler: turnOffHandler
    },
    setSpeed: {
        description: "Устанавливает скорость насоса (RS485 - имитация).",
        parameters: [
            { name: "speed", type: "number", description: "Скорость в процентах (0-100)", required: true }
        ],
        handler: setSpeedHandler
    },
    getStatus: {
      description: "Получает имитированный статус насоса (вкл/выкл, скорость) по RS485.",
      parameters: [],
      handler: getStatusHandler
    }
  }
};