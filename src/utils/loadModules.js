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

            // Проверяем наличие обязательных полей description и commands
            if (moduleExports && typeof moduleExports.description === 'string' && typeof moduleExports.commands === 'object') {
               // Сохраняем метаданные команд
               const commandsMeta = {};
               for (const cmdName in moduleExports.commands) {
                   if (moduleExports.commands.hasOwnProperty(cmdName)) {
                       commandsMeta[cmdName] = {
                           description: moduleExports.commands[cmdName].description,
                           parameters: moduleExports.commands[cmdName].parameters || []
                       };
                   }
               }

               // --- ДОБАВЛЕНО: Сохраняем метаданные полей данных ---
               const dataFieldsMeta = Array.isArray(moduleExports.dataFields) ? moduleExports.dataFields : [];
               // Простая валидация полей данных
               const validatedDataFields = dataFieldsMeta.filter(field =>
                    field && typeof field.name === 'string' && typeof field.description === 'string' && typeof field.type === 'string'
               ).map(field => ({ // Оставляем только нужные поля
                    name: field.name,
                    description: field.description,
                    type: field.type,
                    unit: typeof field.unit === 'string' ? field.unit : undefined // Добавляем unit, если есть
               }));
               // --- КОНЕЦ ДОБАВЛЕНИЯ ---

               modulesMetadata[deviceType][moduleName] = {
                 description: moduleExports.description,
                 commands: commandsMeta,
                 dataFields: validatedDataFields // Сохраняем проверенные поля данных
               };
               logger.debug(`Загружены метаданные модуля: ${deviceType}/${moduleName}`);
            } else {
              logger.warn(`Модуль ${modulePath} не экспортирует description или commands в ожидаемом формате.`);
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

// Функция loadModuleHandlers и экспорт остаются без изменений для этой задачи
const loadModuleHandlers = (deviceType, moduleName) => {
    const modulePath = path.join(__dirname, `../modules/${deviceType}/${moduleName}.js`);
    if (!fs.existsSync(modulePath)) {
        logger.error(`Модуль не найден: ${modulePath}`);
        return null;
    }
    try {
        const moduleExports = require(modulePath);
        return moduleExports.commands || null;
    } catch (error) {
        logger.error(`Ошибка при загрузке обработчиков модуля ${modulePath}: ${error.message}`);
        return null;
    }
};

const allModulesMetadata = loadModulesMetadata();

const loadAllowedModules = () => {
    const allowed = {};
    for (const type in allModulesMetadata) {
        allowed[type] = Object.keys(allModulesMetadata[type]);
    }
    return allowed;
};

module.exports = {
    loadAllowedModules,
    allModulesMetadata,
    loadModuleHandlers
};