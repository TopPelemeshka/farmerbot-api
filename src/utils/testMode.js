// src/utils/testMode.js
// Утилитарный модуль для определения тестовой среды

/**
 * Проверяет, выполняется ли код в тестовой среде
 * @returns {boolean} true если выполняется в тестовой среде
 */
function isTestMode() {
    // 1. Проверка переменных окружения
    if (process.env.NODE_ENV === 'test' || process.env.TESTING === 'true') {
      return true;
    }
  
    // 2. Проверка аргументов командной строки
    if (process.argv.includes('--test') || process.argv.some(arg => arg.includes('mocha'))) {
      return true;
    }
  
    // 3. Проверка стека вызовов на наличие mocha/chai/test
    const stack = new Error().stack || '';
    if (stack.includes('mocha') || stack.includes('chai') || 
        stack.includes('test/') || stack.includes('test\\')) {
      return true;
    }
  
    // 4. Примерные пути к файлам тестов
    const currentFilePath = (new Error().stack || '').split('\n')[2] || '';
    if (currentFilePath.includes('/test/') || currentFilePath.includes('\\test\\') ||
        currentFilePath.includes('.test.js')) {
      return true;
    }
  
    // 5. Проверка, запущен ли скрипт как часть npm test
    if (process.env.npm_lifecycle_event === 'test') {
      return true;
    }
  
    return false;
  }
  
  module.exports = { isTestMode };