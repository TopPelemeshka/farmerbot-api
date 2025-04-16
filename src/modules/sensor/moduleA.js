// src/modules/sensor/moduleA.js

/**
 * Получение данных с сенсора moduleA
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 * @returns {Object} Данные с сенсора
 */
const getData = async (device, interfaceInfo) => {
  // Логика получения данных с сенсора moduleA с учетом интерфейса подключения
  console.log(`[МОДУЛЬ] Датчик ${device.id} снимает показатели через интерфейс ${interfaceInfo.type}.`);
  
  // Обработка различных типов интерфейсов
  switch(interfaceInfo.type) {
    case 'USB':
      console.log('[МОДУЛЬ] Используется прямое USB-подключение.');
      break;
    case 'COM':
      console.log(`[МОДУЛЬ] Используется COM-порт: ${interfaceInfo.config.com_port} со скоростью ${interfaceInfo.config.baud_rate} бод.`);
      break;
    case 'RS485':
      console.log(`[МОДУЛЬ] Используется шина RS-485, адрес устройства: ${interfaceInfo.config.device_address}.`);
      console.log(`[МОДУЛЬ] Параметры шины RS-485: порт ${interfaceInfo.global_config.adapter_port}, скорость ${interfaceInfo.global_config.baud_rate} бод.`);
      break;
    case 'GPIO':
      console.log(`[МОДУЛЬ] Используется прямое подключение к GPIO, порт: ${interfaceInfo.port}, режим: ${interfaceInfo.config.pin_mode}.`);
      break;
    case 'I2C':
      console.log(`[МОДУЛЬ] Используется шина I2C, адрес устройства: ${interfaceInfo.config.i2c_address}, шина: ${interfaceInfo.config.i2c_bus}.`);
      break;
    case 'Bluetooth':
      console.log(`[МОДУЛЬ] Используется Bluetooth, MAC-адрес: ${interfaceInfo.config.mac_address}.`);
      break;
    case 'WiFi':
      console.log(`[МОДУЛЬ] Используется WiFi, IP: ${interfaceInfo.config.ip_address}, порт: ${interfaceInfo.config.port}.`);
      break;
    case 'Other':
      console.log('[МОДУЛЬ] Используется нестандартный интерфейс, применена пользовательская конфигурация.');
      break;
    default:
      console.log(`[МОДУЛЬ] Неизвестный тип интерфейса: ${interfaceInfo.type}.`);
  }
  
  // Если указан порт устройства, используем его
  if (interfaceInfo.port !== undefined && interfaceInfo.port !== null) {
    console.log(`[МОДУЛЬ] Используется порт устройства: ${interfaceInfo.port}.`);
  }
  
  // Имитация получения данных с сенсора (в реальном приложении здесь будет логика взаимодействия с железом)
  // В зависимости от типа интерфейса, могут быть разные способы коммуникации с устройством
  
  // Возвращаем данные сенсора (в данном случае фиктивные)
  return {
    temperature: 22.5, // Температура в градусах Цельсия
    humidity: 55,      // Влажность в процентах
    co2: 400,          // Концентрация CO₂ в ppm
    // Добавьте другие параметры, если сенсор их измеряет
  };
};

module.exports = {
  getData,
};