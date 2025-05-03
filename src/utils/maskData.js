// src/utils/maskData.js

const logger = require('./logger');

// Список ключей, значения которых нужно маскировать (регистронезависимый поиск)
const SENSITIVE_KEYS = [
    'password',
    'key', // Включая API keys
    'secret',
    'apikey',
    'x-api-key',
    'token',
    'authorization', // Обычно содержит Bearer token и т.п.
    'cookie',        // Может содержать сессионные куки
    'db_password',
    'api_keys',      // Если где-то передается список ключей
    'credentials',
    'pin_code',      // Для Bluetooth
    // Добавьте другие ключи по мере необходимости
];

const MASK_PLACEHOLDER = '***';

/**
 * Рекурсивно маскирует чувствительные данные в объекте или массиве.
 * Создает глубокую копию объекта, чтобы не изменять оригинал.
 * @param {*} data - Входные данные (объект, массив или примитив).
 * @returns {*} - Данные с замаскированными значениями.
 */
function maskData(data) {
    // Если данные не являются объектом (включая null) или массивом, возвращаем их как есть
    if (typeof data !== 'object' || data === null) {
        return data;
    }

    // Обработка массивов
    if (Array.isArray(data)) {
        // Рекурсивно маскируем каждый элемент массива
        return data.map(item => maskData(item));
    }

    // Обработка объектов
    const maskedObject = {};
    for (const key in data) {
        // Проверяем, что ключ действительно принадлежит объекту, а не прототипу
        if (Object.prototype.hasOwnProperty.call(data, key)) {
            const lowerCaseKey = key.toLowerCase();
            const value = data[key];

            // Проверяем, нужно ли маскировать ключ
            if (SENSITIVE_KEYS.some(sensitiveKey => lowerCaseKey.includes(sensitiveKey))) {
                maskedObject[key] = MASK_PLACEHOLDER;
            } else if (typeof value === 'object' && value !== null) {
                // Если значение - объект или массив, рекурсивно маскируем его
                maskedObject[key] = maskData(value);
            } else {
                // В противном случае копируем значение как есть
                maskedObject[key] = value;
            }
        }
    }
    return maskedObject;
}

module.exports = maskData;