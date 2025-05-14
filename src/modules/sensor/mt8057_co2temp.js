// src/modules/sensor/mt8057s_co2temp.js
const { execFile } = require('child_process');
const util = require('util');
const path = require('path');
const fs = require('fs');
const os = require('os'); // Для получения домашней директории
const logger = require('../../utils/logger');

const execFileAsync = util.promisify(execFile);

// --- Конфигурация путей и таймаута ВНУТРИ МОДУЛЯ ---
// Пользователь FarmerBot API должен проверить и при необходимости обновить эти пути,
// если его структура директорий отличается.
// Особенно важно проверить YOUR_API_USER.
const API_USER_HOME_DIR = os.homedir(); // Получаем домашнюю директорию текущего пользователя API
const SENSOR_PROJECT_BASE_PATH = path.join(API_USER_HOME_DIR, 'projects', 'co2_sensor_mt8057s');

const DEFAULT_SCRIPT_PATH = path.join(SENSOR_PROJECT_BASE_PATH, 'read_mt8057s.js');
const DEFAULT_CO2MOND_PATH = path.join(SENSOR_PROJECT_BASE_PATH, 'co2mond_bin', 'co2mond');
const DEFAULT_CO2MOND_DATA_DIR = path.join(SENSOR_PROJECT_BASE_PATH, 'co2mond_data');
const DEFAULT_SCRIPT_TIMEOUT_SECONDS = 10;
// ---

const getDataHandler = async (device, parameters, interfaceInfo) => {
  // Используем значения по умолчанию из модуля, если они не переопределены в interface_config (для гибкости)
  const scriptPath = interfaceInfo.config?.scriptPath || DEFAULT_SCRIPT_PATH;
  const co2mondPath = interfaceInfo.config?.co2mondPath || DEFAULT_CO2MOND_PATH;
  const co2mondDataDir = interfaceInfo.config?.co2mondDataDir || DEFAULT_CO2MOND_DATA_DIR;
  const scriptTimeout = (interfaceInfo.config?.timeoutSeconds || DEFAULT_SCRIPT_TIMEOUT_SECONDS) * 1000;

  if (!scriptPath || !co2mondPath || !co2mondDataDir) {
    logger.error(`[MT8057S] Не удалось определить пути в модуле или interface_config для устройства ${device.id}`);
    throw new Error('Необходимые пути (scriptPath, co2mondPath, co2mondDataDir) не определены.');
  }
  
  if (!fs.existsSync(scriptPath)) {
    logger.error(`[MT8057S] Скрипт не найден по пути: ${scriptPath} для устройства ${device.id}`);
    throw new Error(`Скрипт для чтения данных датчика не найден: ${scriptPath}. Проверьте путь в коде модуля или в interface_config.`);
  }

  logger.info(`[MT8057S] Запрос данных для ${device.id}. Скрипт: ${scriptPath}. Таймаут: ${scriptTimeout / 1000}с.`);
  logger.debug(`[MT8057S] Используемые пути: co2mond: ${co2mondPath}, data_dir: ${co2mondDataDir}`);


  try {
    const { stdout, stderr } = await execFileAsync(
        'node',
        [scriptPath],
        {
            timeout: scriptTimeout,
            env: {
                ...process.env,
                CO2MOND_EXECUTABLE_PATH: co2mondPath,
                CO2MOND_DATA_PATH: co2mondDataDir,
                CO2MOND_TIMEOUT_SECONDS: String((scriptTimeout / 1000) - 2) 
            }
        }
    );

    if (stderr) {
      logger.warn(`[MT8057S] Stderr от скрипта ${scriptPath} для ${device.id}: ${stderr.trim()}`);
    }

    const result = JSON.parse(stdout.trim());

    if (result.error) {
      logger.error(`[MT8057S] Ошибка от скрипта ${scriptPath} для ${device.id}: ${result.error}`);
      throw new Error(`Ошибка скрипта: ${result.error}`);
    }

    if (result.co2 === undefined || result.temperature === undefined) {
        logger.error(`[MT8057S] Скрипт ${scriptPath} для ${device.id} вернул неполные данные: ${JSON.stringify(result)}`);
        throw new Error('Скрипт вернул неполные данные (отсутствует CO2 или температура).');
    }
    
    if (isNaN(result.co2) || result.co2 === null || isNaN(result.temperature) || result.temperature === null) {
        logger.error(`[MT8057S] Скрипт ${scriptPath} для ${device.id} вернул некорректные числовые значения: CO2=${result.co2}, Temp=${result.temperature}`);
        throw new Error(`Скрипт вернул некорректные числовые значения для CO2 или температуры.`);
    }

    logger.info(`[MT8057S] Данные для ${device.id} получены: CO2=${result.co2}, Temp=${result.temperature}`);
    return {
      co2: result.co2,
      temperature: result.temperature,
    };

  } catch (error) {
    logger.error(`[MT8057S] Ошибка выполнения скрипта ${scriptPath} для ${device.id}: ${error.message}`);
    if (error.killed) {
      throw new Error(`Таймаут выполнения скрипта (${scriptTimeout / 1000}с) для чтения данных.`);
    }
    if (error.code) {
        throw new Error(`Ошибка скрипта (код ${error.code}): ${error.message}`);
    }
    throw error;
  }
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
  const scriptPath = interfaceInfo.config?.scriptPath || DEFAULT_SCRIPT_PATH;
  const co2mondPath = interfaceInfo.config?.co2mondPath || DEFAULT_CO2MOND_PATH;

  let scriptExists = false;
  let co2mondExists = false;

  if (scriptPath && fs.existsSync(scriptPath)) {
    scriptExists = true;
  }
  if (co2mondPath && fs.existsSync(co2mondPath)) {
    co2mondExists = true;
  }

  const isAvailable = scriptExists && co2mondExists;

  logger.info(`[MT8057S] Запрос статуса для ${device.id}. Скрипт найден: ${scriptExists} (${scriptPath}), co2mond найден: ${co2mondExists} (${co2mondPath})`);
  return {
    is_available: isAvailable,
    status: isAvailable ? 'OK' : 'Error: Check module configuration (scriptPath or co2mondPath missing/invalid)',
    script_path_used: scriptPath,
    co2mond_path_used: co2mondPath,
    interface_type: interfaceInfo.type,
  };
};

module.exports = {
  description: "Датчик CO2 и температуры Даджет KIT MT8057 (через утилиту co2mond и Node.js скрипт). Пути к скрипту и утилите co2mond задаются внутри модуля, но могут быть переопределены в interface_config.",
  dataFields: [
    { name: 'co2', type: 'number', description: 'Уровень CO2', unit: 'ppm' },
    { name: 'temperature', type: 'number', description: 'Температура воздуха', unit: '°C' },
    { name: 'is_available', type: 'boolean', description: 'Доступность датчика (проверка путей к скрипту и co2mond)' },
  ],
  commands: {
    getData: {
      description: "Получает данные CO2 и температуры с датчика MT8057.",
      parameters: [],
      handler: getDataHandler,
    },
    getStatus: {
      description: "Проверяет доступность скрипта и утилиты co2mond согласно путям, указанным в модуле или interface_config.",
      parameters: [],
      handler: getStatusHandler,
    },
  },
};