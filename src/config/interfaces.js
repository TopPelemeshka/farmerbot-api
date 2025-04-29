// src/config/interfaces.js

const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

/**
 * Загружает конфигурации интерфейсов из JSON-файлов
 * @returns {Object} - Объект с конфигурациями интерфейсов
 */
function loadInterfaceConfigs() {
  const interfaces = {};
  const configDir = path.join(process.cwd(), 'configs', 'interfaces');
  
  // Проверяем существование директории
  if (!fs.existsSync(configDir)) {
    logger.warn(`Директория с конфигурациями интерфейсов не существует: ${configDir}. Создаем...`);
    try {
      fs.mkdirSync(configDir, { recursive: true });
      logger.info(`Создана директория для конфигураций интерфейсов: ${configDir}`);
    } catch (error) {
      logger.error(`Ошибка при создании директории для конфигураций интерфейсов: ${error.message}`);
      return getDefaultInterfaces(); // Возвращаем дефолтные интерфейсы при ошибке
    }
  }
  
  // Загружаем все JSON-файлы из директории
  try {
    const files = fs.readdirSync(configDir).filter(file => file.endsWith('.json'));
    
    if (files.length === 0) {
      logger.warn(`Не найдено файлов конфигурации интерфейсов в ${configDir}. Используем дефолтные конфигурации.`);
      return getDefaultInterfaces();
    }
    
    for (const file of files) {
      try {
        const interfaceName = path.basename(file, '.json');
        const configPath = path.join(configDir, file);
        const configContent = fs.readFileSync(configPath, 'utf8');
        const interfaceConfig = JSON.parse(configContent);
        
        // Добавляем загруженную конфигурацию в объект с интерфейсами
        interfaces[interfaceName] = interfaceConfig;
        logger.info(`Загружена конфигурация интерфейса: ${interfaceName}`);
      } catch (error) {
        logger.error(`Ошибка при загрузке конфигурации интерфейса из ${file}: ${error.message}`);
      }
    }
    
    // Если ни один файл не удалось загрузить, используем дефолтные конфигурации
    if (Object.keys(interfaces).length === 0) {
      logger.warn('Не удалось загрузить ни одной конфигурации интерфейса. Используем дефолтные конфигурации.');
      return getDefaultInterfaces();
    }
    
    return interfaces;
  } catch (error) {
    logger.error(`Ошибка при чтении директории конфигураций интерфейсов: ${error.message}`);
    return getDefaultInterfaces();
  }
}

/**
 * Возвращает дефолтные конфигурации интерфейсов
 * @returns {Object} - Объект с дефолтными конфигурациями интерфейсов
 */
function getDefaultInterfaces() {
  return {
    // Минимальный набор дефолтных интерфейсов
    USB: {
      description: 'Подключение устройства напрямую через USB-порт',
      hasPort: false,
      configFields: [],
      globalConfig: {}
    },
    COM: {
      description: 'Подключение устройства через COM-порт (например, Arduino)',
      hasPort: true,
      configFields: [
        {
          name: 'com_port',
          type: 'string',
          description: 'Номер COM-порта, к которому подключено устройство',
          required: true
        },
        {
          name: 'baud_rate',
          type: 'number',
          description: 'Скорость передачи данных (бод)',
          required: true,
          default: 9600,
          options: [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200]
        }
      ],
      globalConfig: {}
    },
    RS485: {
      description: 'Подключение устройства через шину RS-485',
      hasPort: true,
      configFields: [
        {
          name: 'device_address',
          type: 'number',
          description: 'Адрес устройства на шине RS-485 (1-255)',
          required: true,
          min: 1,
          max: 255
        }
      ],
      globalConfig: {
        adapter_port: 'COM1',
        baud_rate: 9600
      }
    }
  };
}

// Загружаем конфигурации интерфейсов при старте модуля
const interfacesConfig = loadInterfaceConfigs();

/**
 * Получить список доступных интерфейсов для фронтенда
 * @returns {Object} Информация о доступных интерфейсах
 */
const getAvailableInterfaces = () => {
  const interfaces = {};
  
  Object.keys(interfacesConfig).forEach(interfaceType => {
    interfaces[interfaceType] = {
      description: interfacesConfig[interfaceType].description,
      hasPort: interfacesConfig[interfaceType].hasPort,
      configFields: interfacesConfig[interfaceType].configFields
    };
  });
  
  return interfaces;
};

/**
 * Получить глобальную конфигурацию для указанного интерфейса
 * @param {string} interfaceType - Тип интерфейса
 * @returns {Object} Глобальная конфигурация
 */
const getInterfaceGlobalConfig = (interfaceType) => {
  if (interfacesConfig[interfaceType]) {
    return interfacesConfig[interfaceType].globalConfig || {};
  }
  return {};
};

/**
 * Сохранить глобальную конфигурацию интерфейса
 * @param {string} interfaceType - Тип интерфейса
 * @param {Object} config - Обновленная глобальная конфигурация
 * @returns {boolean} Успешно ли сохранена конфигурация
 */
const saveInterfaceGlobalConfig = (interfaceType, config) => {
  try {
    if (!interfacesConfig[interfaceType]) {
      logger.error(`Попытка сохранения глобальной конфигурации для несуществующего интерфейса: ${interfaceType}`);
      return false;
    }
    
    // Обновляем глобальную конфигурацию в памяти
    interfacesConfig[interfaceType].globalConfig = { ...config };
    
    // Сохраняем обновленную конфигурацию в файл
    const configDir = path.join(process.cwd(), 'configs', 'interfaces');
    const configPath = path.join(configDir, `${interfaceType}.json`);
    
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }
    
    fs.writeFileSync(configPath, JSON.stringify(interfacesConfig[interfaceType], null, 2));
    logger.info(`Глобальная конфигурация интерфейса ${interfaceType} успешно сохранена в файл`);
    
    return true;
  } catch (error) {
    logger.error(`Ошибка при сохранении глобальной конфигурации интерфейса ${interfaceType}: ${error.message}`);
    return false;
  }
};

/**
 * Проверка валидности конфигурации интерфейса
 * @param {string} interfaceType - Тип интерфейса
 * @param {Object} config - Конфигурация для проверки
 * @returns {Array} Массив ошибок или пустой массив, если конфигурация валидна
 */
const validateInterfaceConfig = (interfaceType, config) => {
  const errors = [];
  
  if (!interfacesConfig[interfaceType]) {
    errors.push(`Неизвестный тип интерфейса: ${interfaceType}`);
    return errors;
  }
  
  const { configFields } = interfacesConfig[interfaceType];
  
  if (!configFields || !Array.isArray(configFields)) {
    return errors;
  }
  
  configFields.forEach(field => {
    if (field.required && (!config || config[field.name] === undefined || config[field.name] === null)) {
      errors.push(`Обязательное поле ${field.name} отсутствует в конфигурации интерфейса ${interfaceType}`);
    } else if (config && config[field.name] !== undefined) {
      // Проверка типа данных
      if (field.type === 'number' && typeof config[field.name] !== 'number') {
        errors.push(`Поле ${field.name} должно быть числом`);
      } else if (field.type === 'string' && typeof config[field.name] !== 'string') {
        errors.push(`Поле ${field.name} должно быть строкой`);
      }
      
      // Проверка минимального и максимального значения для чисел
      if (field.type === 'number') {
        if (field.min !== undefined && config[field.name] < field.min) {
          errors.push(`Поле ${field.name} должно быть не меньше ${field.min}`);
        }
        if (field.max !== undefined && config[field.name] > field.max) {
          errors.push(`Поле ${field.name} должно быть не больше ${field.max}`);
        }
      }
      
      // Проверка опций для полей с ограниченным набором значений
      if (field.options && !field.options.includes(config[field.name])) {
        errors.push(`Значение поля ${field.name} должно быть одним из: ${field.options.join(', ')}`);
      }
    }
  });
  
  return errors;
};

/**
 * Создать или обновить конфигурацию интерфейса
 * @param {string} interfaceType - Тип интерфейса
 * @param {Object} config - Конфигурация интерфейса
 * @returns {Object} Результат операции с данными об успехе или ошибках
 */
const updateInterface = (interfaceType, config) => {
  try {
    if (!interfaceType || typeof interfaceType !== 'string') {
      return { success: false, error: 'Не указан тип интерфейса' };
    }
    
    // Проверяем, существует ли интерфейс
    const existingInterface = interfacesConfig[interfaceType];
    const isNew = !existingInterface;
    
    // Если интерфейс не существует, проверяем минимальные требования
    if (isNew) {
      if (!config.description || !config.configFields) {
        return { 
          success: false, 
          error: 'Для создания нового интерфейса необходимы поля description и configFields' 
        };
      }
    }
    
    // Для существующего интерфейса валидируем обновленные поля
    const newConfig = isNew ? config : { ...existingInterface, ...config };
    
    // Сохраняем конфигурацию в файл
    const configDir = path.join(process.cwd(), 'configs', 'interfaces');
    const configPath = path.join(configDir, `${interfaceType}.json`);
    
    if (!fs.existsSync(configDir)) {
      fs.mkdirSync(configDir, { recursive: true });
    }
    
    fs.writeFileSync(configPath, JSON.stringify(newConfig, null, 2));
    
    // Обновляем конфигурацию в памяти
    interfacesConfig[interfaceType] = newConfig;
    
    logger.info(`${isNew ? 'Создана' : 'Обновлена'} конфигурация интерфейса ${interfaceType}`);
    
    return { 
      success: true, 
      message: `Интерфейс ${interfaceType} успешно ${isNew ? 'создан' : 'обновлен'}` 
    };
  } catch (error) {
    logger.error(`Ошибка при ${existingInterface ? 'обновлении' : 'создании'} интерфейса ${interfaceType}: ${error.message}`);
    return { success: false, error: error.message };
  }
};

module.exports = {
  interfacesConfig,
  getAvailableInterfaces,
  getInterfaceGlobalConfig,
  saveInterfaceGlobalConfig,
  validateInterfaceConfig,
  updateInterface
};