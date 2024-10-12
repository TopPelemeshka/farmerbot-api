// src/utils/loadModules.js

const fs = require('fs');
const path = require('path');

/**
 * Загружает допустимые модули для каждого типа устройства из директории modules.
 * Структура директорий должна быть следующей:
 * modules/
 * ├── sensor/
 * │   ├── moduleA.js
 * │   └── moduleB.js
 * ├── camera/
 * │   ├── moduleA.js
 * │   └── moduleB.js
 * └── ...
 *
 * @returns {Object} Карта допустимых модулей для каждого типа устройства.
 */
const loadAllowedModules = () => {
  const modulesDir = path.join(__dirname, '../modules');
  const deviceTypes = fs.readdirSync(modulesDir).filter(dir => {
    return fs.statSync(path.join(modulesDir, dir)).isDirectory();
  });

  const allowedModules = {};

  deviceTypes.forEach(deviceType => {
    const deviceModulesDir = path.join(modulesDir, deviceType);
    const moduleFiles = fs.readdirSync(deviceModulesDir).filter(file => file.endsWith('.js'));
    const moduleNames = moduleFiles.map(file => path.basename(file, '.js'));
    allowedModules[deviceType] = moduleNames;
  });

  return allowedModules;
};

module.exports = loadAllowedModules;
