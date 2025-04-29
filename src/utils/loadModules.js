// src/utils/loadModules.js

const fs = require('fs');
const path = require('path');
const logger = require('./logger'); // Убедитесь, что логгер подключен

/**
 * Загружает метаданные всех доступных модулей.
 * Структура директорий: modules/{deviceType}/{moduleName}.js
 * Каждый модуль должен экспортировать объект с полями 'description' и 'commands'.
 *
 * @returns {Object} Карта метаданных модулей: { deviceType: { moduleName: { description: '...', commands: {...} } } }
 */
const loadModulesMetadata = () => {
  const modulesDir = path.join(__dirname, '../modules');
  const modulesMetadata = {};

  try {
    const deviceTypes = fs.readdirSync(modulesDir).filter(dir => {
      const dirPath = path.join(modulesDir, dir);
      return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
    });

    deviceTypes.forEach(deviceType => {
      modulesMetadata[deviceType] = {};
      const deviceModulesDir = path.join(modulesDir, deviceType);

      try {
        const moduleFiles = fs.readdirSync(deviceModulesDir).filter(file => file.endsWith('.js'));

        moduleFiles.forEach(file => {
          const moduleName = path.basename(file, '.js');
          const modulePath = path.join(deviceModulesDir, file);

          try {
            // Используем require для загрузки модуля
            const moduleExports = require(modulePath);

            // Проверяем наличие необходимых полей
            if (moduleExports && typeof moduleExports.description === 'string' && typeof moduleExports.commands === 'object') {
               // Сохраняем только метаданные (описание и команды), без обработчиков
               const commandsMeta = {};
               for (const cmdName in moduleExports.commands) {
                   if (moduleExports.commands.hasOwnProperty(cmdName)) {
                       commandsMeta[cmdName] = {
                           description: moduleExports.commands[cmdName].description,
                           parameters: moduleExports.commands[cmdName].parameters || []
                       };
                   }
               }

               modulesMetadata[deviceType][moduleName] = {
                 description: moduleExports.description,
                 commands: commandsMeta
               };
               logger.debug(`Загружены метаданные модуля: ${deviceType}/${moduleName}`);
            } else {
              logger.warn(`Модуль ${modulePath} не экспортирует метаданные в ожидаемом формате (description, commands).`);
            }
          } catch (requireError) {
            logger.error(`Ошибка при загрузке модуля ${modulePath}: ${requireError.message}`);
          }
        });
      } catch (readDirError) {
         logger.error(`Ошибка при чтении директории модулей ${deviceModulesDir}: ${readDirError.message}`);
      }
    });
  } catch (error) {
     logger.error(`Ошибка при сканировании директории модулей ${modulesDir}: ${error.message}`);
  }

  return modulesMetadata;
};

/**
 * Загружает обработчики команд для конкретного модуля.
 * @param {string} deviceType - Тип устройства (e.g., 'lamp').
 * @param {string} moduleName - Имя модуля (e.g., 'test_lamp_basic').
 * @returns {Object|null} - Объект с командами и их обработчиками или null, если модуль не найден.
 */
const loadModuleHandlers = (deviceType, moduleName) => {
    const modulePath = path.join(__dirname, `../modules/${deviceType}/${moduleName}.js`);
    if (!fs.existsSync(modulePath)) {
        logger.error(`Модуль не найден: ${modulePath}`);
        return null;
    }
    try {
        const moduleExports = require(modulePath);
        // Возвращаем только объект commands, содержащий обработчики
        return moduleExports.commands || null;
    } catch (error) {
        logger.error(`Ошибка при загрузке обработчиков модуля ${modulePath}: ${error.message}`);
        return null;
    }
};


// Загружаем метаданные один раз при старте
const allModulesMetadata = loadModulesMetadata();

// Функция для получения имен модулей (старая функциональность для совместимости)
const loadAllowedModules = () => {
    const allowed = {};
    for (const type in allModulesMetadata) {
        allowed[type] = Object.keys(allModulesMetadata[type]);
    }
    return allowed;
};


module.exports = {
    loadAllowedModules, // Оставляем для совместимости
    allModulesMetadata,
    loadModuleHandlers
};