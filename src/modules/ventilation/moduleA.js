// src/modules/ventilation/moduleA.js

/**
 * Включение системы вентиляции с указанной мощностью
 * @param {Object} device - Устройство из базы данных
 * @param {number} power - Мощность вентиляции в процентах (0-100)
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 */
const turnOn = async (device, power = 100, interfaceInfo) => {
  // Логика включения вентиляции с учетом интерфейса подключения
  console.log(`[МОДУЛЬ] Вентиляция ${device.id} включается с мощностью ${power}% через интерфейс ${interfaceInfo.type}.`);
  
  // Обработка различных типов интерфейсов
  switch(interfaceInfo.type) {
    case 'USB':
      console.log('[МОДУЛЬ] Используется прямое USB-подключение для управления вентиляцией.');
      console.log(`[МОДУЛЬ] Отправка команды включения вентиляции с мощностью ${power}%.`);
      break;
    case 'COM':
      console.log(`[МОДУЛЬ] Отправка команды через COM-порт: ${interfaceInfo.config.com_port}.`);
      console.log(`[МОДУЛЬ] Команда: VENT:ON:${power}`);
      break;
    case 'RS485':
      console.log(`[МОДУЛЬ] Отправка команды по шине RS-485 на адрес ${interfaceInfo.config.device_address}.`);
      console.log(`[МОДУЛЬ] Команда включения вентиляции с мощностью ${power}%.`);
      break;
    case 'GPIO':
      if (power === 100) {
        console.log(`[МОДУЛЬ] Установка GPIO пина ${interfaceInfo.port} в высокий уровень.`);
      } else {
        console.log(`[МОДУЛЬ] Установка PWM на GPIO пине ${interfaceInfo.port} со значением ${power}%.`);
      }
      break;
    case 'WiFi':
      console.log(`[МОДУЛЬ] Отправка HTTP запроса на IP: ${interfaceInfo.config.ip_address}:${interfaceInfo.config.port}/ventilation/on?power=${power}.`);
      break;
    case 'Other':
      console.log('[МОДУЛЬ] Используется нестандартный интерфейс для управления вентиляцией.');
      break;
    default:
      console.log(`[МОДУЛЬ] Неизвестный тип интерфейса: ${interfaceInfo.type}.`);
  }
  
  // Если указан порт устройства, используем его
  if (interfaceInfo.port !== undefined && interfaceInfo.port !== null) {
    console.log(`[МОДУЛЬ] Используется порт устройства: ${interfaceInfo.port}.`);
  }
  
  // В реальном приложении здесь будет логика взаимодействия с железом
};

/**
 * Выключение системы вентиляции
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 */
const turnOff = async (device, interfaceInfo) => {
  // Логика выключения вентиляции с учетом интерфейса подключения
  console.log(`[МОДУЛЬ] Вентиляция ${device.id} выключается через интерфейс ${interfaceInfo.type}.`);
  
  // Обработка различных типов интерфейсов
  switch(interfaceInfo.type) {
    case 'USB':
      console.log('[МОДУЛЬ] Используется прямое USB-подключение для выключения вентиляции.');
      break;
    case 'COM':
      console.log(`[МОДУЛЬ] Отправка команды выключения через COM-порт: ${interfaceInfo.config.com_port}.`);
      console.log('[МОДУЛЬ] Команда: VENT:OFF');
      break;
    case 'RS485':
      console.log(`[МОДУЛЬ] Отправка команды выключения по шине RS-485 на адрес ${interfaceInfo.config.device_address}.`);
      break;
    case 'GPIO':
      console.log(`[МОДУЛЬ] Установка GPIO пина ${interfaceInfo.port} в низкий уровень.`);
      break;
    case 'WiFi':
      console.log(`[МОДУЛЬ] Отправка HTTP запроса на IP: ${interfaceInfo.config.ip_address}:${interfaceInfo.config.port}/ventilation/off.`);
      break;
    case 'Other':
      console.log('[МОДУЛЬ] Используется нестандартный интерфейс для выключения вентиляции.');
      break;
    default:
      console.log(`[МОДУЛЬ] Неизвестный тип интерфейса: ${interfaceInfo.type}.`);
  }
  
  // Если указан порт устройства, используем его
  if (interfaceInfo.port !== undefined && interfaceInfo.port !== null) {
    console.log(`[МОДУЛЬ] Используется порт устройства: ${interfaceInfo.port}.`);
  }
  
  // В реальном приложении здесь будет логика взаимодействия с железом
};

module.exports = {
  turnOn,
  turnOff,
};