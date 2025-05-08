// src/modules/ventilation/test_ventilation_basic.js
const logger = require('../../utils/logger');
// --- ИМПОРТ СЕРВИСА УВЕДОМЛЕНИЙ ---
const { createNotification } = require('../../services/notificationService');

let ventilationState = {
    is_active: false,
    power: 0,
    filter_status: 'ok', // Добавим статус фильтра
    status_call_count: 0, // Счетчик вызовов статуса
    maintenance_notified: false, // Флаг, что уведомление уже отправлено
};

// --- Обработчики команд ---

const turnOnHandler = async (device, parameters, interfaceInfo) => {
  const power = parameters?.power ?? 100;
  logger.info(`[VENTILATION_TEST_BASIC] Вентиляция ${device.id} включается с мощностью ${power}% через интерфейс ${interfaceInfo.type}.`);
  ventilationState.is_active = true;
  ventilationState.power = power;
  return { success: true, state: { is_active: true, power: power } };
};

const turnOffHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[VENTILATION_TEST_BASIC] Вентиляция ${device.id} выключается через интерфейс ${interfaceInfo.type}.`);
  ventilationState.is_active = false;
  ventilationState.power = 0;
  return { success: true, state: { is_active: false, power: 0 } };
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
    logger.info(`[VENTILATION_TEST_BASIC] Запрос статуса для ${device.id}.`);
    ventilationState.status_call_count++; // Увеличиваем счетчик

    // Имитация необходимости замены фильтра после 3 запросов статуса
    if (ventilationState.status_call_count >= 3) {
        ventilationState.filter_status = 'replace_needed';
        // Отправляем уведомление, если еще не отправляли
        if (!ventilationState.maintenance_notified) {
            logger.info(`[VENTILATION_TEST_BASIC] Имитация: фильтр для ${device.id} требует замены. Отправка уведомления...`);
            // --- ОТПРАВКА УВЕДОМЛЕНИЯ ---
            await createNotification(
                'device_maintenance', // Новый тип
                'warning',            // Уровень предупреждения
                `Требуется замена фильтра для устройства вентиляции "${device.name}" (ID: ${device.id}).`,
                { id: device.id, type: 'device' } // Связываем с устройством
            );
            ventilationState.maintenance_notified = true; // Ставим флаг
        }
    }

    let rpm = null;
    if (device.performance && ventilationState.is_active) {
        rpm = Math.round((device.performance * ventilationState.power) / 100);
    }
    return {
        is_active: ventilationState.is_active,
        power: ventilationState.power,
        current_rpm: rpm,
        max_rpm: device.performance || null,
        status: ventilationState.is_active ? 'Active' : 'Inactive',
        filter_status: ventilationState.filter_status, // Возвращаем статус фильтра
        interface_type: interfaceInfo.type,
    };
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Базовый тестовый модуль для системы вентиляции. Имитирует включение/выключение, получение статуса и **генерирует уведомление о замене фильтра**.",
  dataFields: [
    { name: 'is_active', type: 'boolean', description: 'Состояние вентиляции (Вкл/Выкл)' },
    { name: 'power', type: 'number', description: 'Текущая мощность вентиляции', unit: '%' },
    { name: 'current_rpm', type: 'number', description: 'Текущие обороты вентилятора (расчетные)', unit: 'RPM' },
    { name: 'max_rpm', type: 'number', description: 'Максимальные обороты вентилятора (из performance)', unit: 'RPM' },
    { name: 'status', type: 'string', description: 'Текстовый статус (Active/Inactive)' },
    { name: 'filter_status', type: 'string', description: 'Состояние фильтра (ok/replace_needed)' }
  ],
  commands: {
    turnOn: {
      description: "Включает вентиляцию с заданной мощностью (имитация).",
      parameters: [
        { name: "power", type: "number", description: "Мощность в процентах (0-100)", required: false, default: 100 }
      ],
      handler: turnOnHandler
    },
    turnOff: {
      description: "Выключает вентиляцию (имитация).",
      parameters: [],
      handler: turnOffHandler
    },
    getStatus: {
      description: "Получает смоделированный статус вентиляции. После нескольких вызовов имитирует необходимость замены фильтра и отправляет уведомление.",
      parameters: [],
      handler: getStatusHandler
    }
  }
};