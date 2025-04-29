// src/modules/irrigation/moduleA.js

/**
 * Включение системы полива
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 */
const turnOn = async (device, interfaceInfo) => {
  // Логика включения системы полива с учетом интерфейса подключения
  console.log(`[МОДУЛЬ] Полив ${device.id} включается через интерфейс ${interfaceInfo.type}.`);
  
  // Обработка различных типов интерфейсов
  switch(interfaceInfo.type) {
    case 'USB':
      console.log('[МОДУЛЬ] Используется прямое USB-подключение для управления поливом.');
      break;
    case 'COM':
      console.log(`[МОДУЛЬ] Отправка команды на COM-порт: ${interfaceInfo.config.com_port}.`);
      break;
    case 'RS485':
      console.log(`[МОДУЛЬ] Отправка команды по шине RS-485 на адрес ${interfaceInfo.config.device_address}.`);
      break;
    case 'GPIO':
      console.log(`[МОДУЛЬ] Установка GPIO пина ${interfaceInfo.port} в высокий уровень.`);
      break;
    case 'WiFi':
      console.log(`[МОДУЛЬ] Отправка HTTP запроса на IP: ${interfaceInfo.config.ip_address}:${interfaceInfo.config.port}/irrigation/on.`);
      break;
    case 'Other':
      console.log('[МОДУЛЬ] Используется нестандартный интерфейс для управления поливом.');
      break;
    default:
      console.log(`[МОДУЛЬ] Неизвестный тип интерфейса: ${interfaceInfo.type}.`);
  }
  
  // Если указан порт устройства, используем его
  if (interfaceInfo.port !== undefined && interfaceInfo.port !== null) {
    console.log(`[МОДУЛЬ] Используется порт устройства: ${interfaceInfo.port}.`);
  }
};

/**
 * Выключение системы полива
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 */
const turnOff = async (device, interfaceInfo) => {
  // Логика выключения системы полива с учетом интерфейса подключения
  console.log(`[МОДУЛЬ] Полив ${device.id} выключается через интерфейс ${interfaceInfo.type}.`);
  
  // Обработка различных типов интерфейсов
  switch(interfaceInfo.type) {
    case 'USB':
      console.log('[МОДУЛЬ] Используется прямое USB-подключение для выключения полива.');
      break;
    case 'COM':
      console.log(`[МОДУЛЬ] Отправка команды выключения на COM-порт: ${interfaceInfo.config.com_port}.`);
      break;
    case 'RS485':
      console.log(`[МОДУЛЬ] Отправка команды выключения по шине RS-485 на адрес ${interfaceInfo.config.device_address}.`);
      break;
    case 'GPIO':
      console.log(`[МОДУЛЬ] Установка GPIO пина ${interfaceInfo.port} в низкий уровень.`);
      break;
    case 'WiFi':
      console.log(`[МОДУЛЬ] Отправка HTTP запроса на IP: ${interfaceInfo.config.ip_address}:${interfaceInfo.config.port}/irrigation/off.`);
      break;
    case 'Other':
      console.log('[МОДУЛЬ] Используется нестандартный интерфейс для выключения полива.');
      break;
    default:
      console.log(`[МОДУЛЬ] Неизвестный тип интерфейса: ${interfaceInfo.type}.`);
  }
  
  // Если указан порт устройства, используем его
  if (interfaceInfo.port !== undefined && interfaceInfo.port !== null) {
    console.log(`[МОДУЛЬ] Используется порт устройства: ${interfaceInfo.port}.`);
  }
};

/**
 * Подача заданного объема воды
 * @param {Object} device - Устройство из базы данных
 * @param {number} volume - Объем воды в миллилитрах
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 */
const waterVolume = async (device, volume, interfaceInfo) => {
  const performance = device.performance; // л/час
  if (!performance || performance <= 0) {
    throw new Error(`Неверная производительность для устройства ${device.id}.`);
  }

  // Расчёт времени работы для подачи заданного объёма воды
  const timeInHours = volume / 1000 / performance; // Конвертируем мл в литры
  const timeInMilliseconds = timeInHours * 60 * 60 * 1000;

  // Логика подачи воды с учетом интерфейса подключения
  console.log(`[МОДУЛЬ] Полив ${device.id} запускается с объёмом ${volume} мл через интерфейс ${interfaceInfo.type}.`);
  
  // Обработка различных типов интерфейсов
  switch(interfaceInfo.type) {
    case 'USB':
      console.log('[МОДУЛЬ] Используется прямое USB-подключение для управления поливом.');
      break;
    case 'COM':
      console.log(`[МОДУЛЬ] Отправка команды на COM-порт: ${interfaceInfo.config.com_port}.`);
      console.log(`[МОДУЛЬ] Команда полива: WATER:${volume}`);
      break;
    case 'RS485':
      console.log(`[МОДУЛЬ] Отправка команды по шине RS-485 на адрес ${interfaceInfo.config.device_address}.`);
      console.log(`[МОДУЛЬ] Команда полива с объемом ${volume} мл.`);
      break;
    case 'GPIO':
      console.log(`[МОДУЛЬ] Установка GPIO пина ${interfaceInfo.port} в высокий уровень на ${timeInMilliseconds} мс.`);
      break;
    case 'WiFi':
      console.log(`[МОДУЛЬ] Отправка HTTP запроса на IP: ${interfaceInfo.config.ip_address}:${interfaceInfo.config.port}/irrigation/volume?ml=${volume}.`);
      break;
    case 'Other':
      console.log('[МОДУЛЬ] Используется нестандартный интерфейс для управления поливом.');
      break;
    default:
      console.log(`[МОДУЛЬ] Неизвестный тип интерфейса: ${interfaceInfo.type}.`);
  }
  
  // Если указан порт устройства, используем его
  if (interfaceInfo.port !== undefined && interfaceInfo.port !== null) {
    console.log(`[МОДУЛЬ] Используется порт устройства: ${interfaceInfo.port}.`);
  }

  await turnOn(device, interfaceInfo);

  console.log(`[МОДУЛЬ] Полив ${device.id} будет работать ${timeInMilliseconds} мс для подачи ${volume} мл воды.`);

  // Планируем отключение устройства после заданного времени
  setTimeout(async () => {
    await turnOff(device, interfaceInfo);
    console.log(`[МОДУЛЬ] Полив ${device.id} завершён.`);
  }, timeInMilliseconds);
};

module.exports = {
  turnOn,
  turnOff,
  waterVolume,
};