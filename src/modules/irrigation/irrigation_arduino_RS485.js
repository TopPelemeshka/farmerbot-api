// src/modules/irrigation/irrigation_arduino_rs485.js

const { SerialPort } = require('serialport');
const logger = require('../../utils/logger');

/**
 * Отправка команды на устройство полива через RS-485
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения
 * @param {string} command - Команда для отправки ('0', '1', 'Wxxyy', 'S')
 * @returns {Promise<Object>} - Результат выполнения команды
 */
const sendCommand = async (device, interfaceInfo, command) => {
  return new Promise((resolve, reject) => {
    // Проверяем тип интерфейса
    if (interfaceInfo.type !== 'RS485') {
      return reject(new Error(`Интерфейс ${interfaceInfo.type} не поддерживается для этого модуля. Требуется RS485.`));
    }

    // Получаем необходимые параметры из конфигурации интерфейса
    const portName = interfaceInfo.global_config.adapter_port;
    if (!portName) {
      return reject(new Error('Не указан порт адаптера RS-485 в глобальной конфигурации'));
    }

    const deviceAddress = interfaceInfo.config.device_address;
    if (!deviceAddress) {
      return reject(new Error('Не указан адрес устройства в конфигурации интерфейса'));
    }

    // Настройки порта
    const baudRate = interfaceInfo.global_config.baud_rate || 9600;
    const dataBits = interfaceInfo.global_config.data_bits || 8;
    const parity = interfaceInfo.global_config.parity || 'none';
    const stopBits = interfaceInfo.global_config.stop_bits || 1;
    const timeout = interfaceInfo.global_config.timeout || 2000;

    logger.info(`[IRRIGATION_RS485] Подключение к порту ${portName} со скоростью ${baudRate} бод для устройства с адресом ${deviceAddress}`);

    try {
      // Создаем экземпляр SerialPort
      const port = new SerialPort({
        path: portName,
        baudRate,
        dataBits,
        parity,
        stopBits,
        autoOpen: false
      });

      // Обработка ошибок
      port.on('error', (err) => {
        logger.error(`[IRRIGATION_RS485] Ошибка последовательного порта: ${err.message}`);
        reject(err);
      });

      // Флаг для отслеживания получения ответа
      let responseReceived = false;

      // Таймаут для ожидания ответа
      const responseTimeout = setTimeout(() => {
        if (!responseReceived) {
          port.close();
          reject(new Error(`Таймаут ожидания ответа от устройства ${deviceAddress}`));
        }
      }, timeout);

      // Открытие порта
      port.open((err) => {
        if (err) {
          clearTimeout(responseTimeout);
          logger.error(`[IRRIGATION_RS485] Не удалось открыть порт ${portName}: ${err.message}`);
          return reject(err);
        }

        logger.info(`[IRRIGATION_RS485] Порт ${portName} открыт успешно.`);

        // Формируем сообщение для отправки
        // Для команды W (полив с заданным объемом) добавляем байты объема
        let message;
        if (command.charAt(0) === 'W') {
          // Разделяем объем на два байта (MSB, LSB)
          const volume = parseInt(command.substring(1), 10);
          const volumeHigh = (volume >> 8) & 0xFF;
          const volumeLow = volume & 0xFF;
          message = Buffer.from([deviceAddress, 'W'.charCodeAt(0), volumeHigh, volumeLow]);
          logger.info(`[IRRIGATION_RS485] Отправка команды полива с объемом ${volume} мл на устройство ${deviceAddress}`);
        } else {
          message = Buffer.from([deviceAddress, command.charCodeAt(0)]);
          logger.info(`[IRRIGATION_RS485] Отправка команды "${command}" на устройство ${deviceAddress}`);
        }

        // Обработчик для приема данных - ожидаем расширенный ответ для команды S
        const expectedLength = command === 'S' ? 12 : 4;
        
        // Дополнительный буфер для сбора данных, если они придут в несколько пакетов
        let responseBuffer = Buffer.alloc(0);
        
        port.on('data', (data) => {
          // Добавляем данные к буферу
          responseBuffer = Buffer.concat([responseBuffer, data]);
          
          // Если получили достаточно данных или превысили размер ожидаемого ответа
          if (responseBuffer.length >= expectedLength || responseBuffer.length > 20) {
            responseReceived = true;
            clearTimeout(responseTimeout);
            
            // Проверяем корректность ответа
            if (responseBuffer.length < 4) {
              port.close();
              logger.error(`[IRRIGATION_RS485] Получен некорректный ответ: ${responseBuffer.toString('hex')}`);
              return reject(new Error('Некорректный формат ответа (слишком короткий)'));
            }

            // Разбор базового ответа
            const receivedAddress = responseBuffer[0];
            const receivedStatus = String.fromCharCode(responseBuffer[1]);
            const pumpState = String.fromCharCode(responseBuffer[2]) === '1'; // '1' = вкл, '0' = выкл

            // Проверка адреса устройства
            if (receivedAddress !== deviceAddress) {
              port.close();
              logger.error(`[IRRIGATION_RS485] Ответ получен от другого устройства: ${receivedAddress}`);
              return reject(new Error(`Ответ получен от другого устройства (адрес: ${receivedAddress})`));
            }

            // Результат в зависимости от типа команды
            let result = {
              status: 'OK',
              pump_state: pumpState
            };

            // Расширенный ответ на команду S (статус)
            if (command === 'S' && responseBuffer.length >= 12) {
              // Чтение всех данных из расширенного ответа
              const curVolHigh = responseBuffer[3];
              const curVolLow = responseBuffer[4];
              const totalVolHigh = responseBuffer[5];
              const totalVolLow = responseBuffer[6];
              const dailyVolHigh = responseBuffer[7];
              const dailyVolLow = responseBuffer[8];
              const lastVolHigh = responseBuffer[9];
              const lastVolLow = responseBuffer[10];
              
              // Собираем 16-битные значения из байтов
              const currentVol = (curVolHigh << 8) | curVolLow;
              const totalVol = (totalVolHigh << 8) | totalVolLow;
              const dailyVol = (dailyVolHigh << 8) | dailyVolLow;
              const lastVol = (lastVolHigh << 8) | lastVolLow;
              
              // Дополняем результат
              result.current_volume = currentVol;
              result.total_volume = totalVol;
              result.daily_volume = dailyVol;
              result.last_volume = lastVol;
              
              logger.info(`[IRRIGATION_RS485] Получены расширенные данные статуса: ` +
                         `текущий объем ${currentVol} мл, общий объем ${totalVol} л, ` +
                         `дневной объем ${dailyVol} мл, последний объем ${lastVol} мл`);
            } else if (responseBuffer.length >= 4) {
              // Для обычных команд получаем только текущий объем
              result.current_volume = responseBuffer[3];
            }
            
            // Закрываем порт
            port.close((err) => {
              if (err) {
                logger.warn(`[IRRIGATION_RS485] Ошибка при закрытии порта: ${err.message}`);
              } else {
                logger.info(`[IRRIGATION_RS485] Порт ${portName} закрыт`);
              }
            });

            // Анализируем статус ответа
            if (receivedStatus === 'K') {
              logger.info(`[IRRIGATION_RS485] Команда выполнена успешно. Состояние помпы: ${pumpState ? 'ВКЛ' : 'ВЫКЛ'}`);
              resolve(result);
            } else {
              logger.error(`[IRRIGATION_RS485] Устройство сообщило об ошибке: ${receivedStatus}`);
              reject(new Error(`Ошибка устройства: ${receivedStatus}`));
            }
          }
        });

        // Отправляем команду
        port.write(message, (err) => {
          if (err) {
            clearTimeout(responseTimeout);
            port.close();
            logger.error(`[IRRIGATION_RS485] Ошибка при отправке команды: ${err.message}`);
            reject(err);
          }
          
          // Принудительно отправляем буфер
          port.drain((err) => {
            if (err) {
              logger.warn(`[IRRIGATION_RS485] Ошибка при drain: ${err.message}`);
            }
            logger.info('[IRRIGATION_RS485] Команда отправлена успешно');
          });
        });
      });
    } catch (error) {
      logger.error(`[IRRIGATION_RS485] Ошибка: ${error.message}`);
      reject(error);
    }
  });
};

/**
 * Включение системы полива
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 */
const turnOn = async (device, interfaceInfo) => {
  logger.info(`[IRRIGATION_RS485] Включение системы полива ID=${device.id}`);
  
  try {
    // Отправляем команду включения '1'
    const result = await sendCommand(device, interfaceInfo, '1');
    logger.info(`[IRRIGATION_RS485] Система полива ID=${device.id} успешно включена`);
    return result;
  } catch (error) {
    logger.error(`[IRRIGATION_RS485] Ошибка при включении системы полива ID=${device.id}: ${error.message}`);
    throw error;
  }
};

/**
 * Выключение системы полива
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 */
const turnOff = async (device, interfaceInfo) => {
  logger.info(`[IRRIGATION_RS485] Выключение системы полива ID=${device.id}`);
  
  try {
    // Отправляем команду выключения '0'
    const result = await sendCommand(device, interfaceInfo, '0');
    logger.info(`[IRRIGATION_RS485] Система полива ID=${device.id} успешно выключена`);
    return result;
  } catch (error) {
    logger.error(`[IRRIGATION_RS485] Ошибка при выключении системы полива ID=${device.id}: ${error.message}`);
    throw error;
  }
};

/**
 * Подача заданного объема воды
 * @param {Object} device - Устройство из базы данных
 * @param {number} volume - Объем воды в миллилитрах
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 */
const waterVolume = async (device, volume, interfaceInfo) => {
  if (!volume || volume <= 0) {
    throw new Error(`Некорректный объем воды: ${volume} мл`);
  }

  // Ограничиваем объем до 65535 мл (максимум для 2 байт)
  volume = Math.min(volume, 65535);
  
  logger.info(`[IRRIGATION_RS485] Запуск полива с объемом ${volume} мл для устройства ID=${device.id}`);
  
  try {
    // Отправляем команду полива "W" с объемом
    const result = await sendCommand(device, interfaceInfo, `W${volume}`);
    logger.info(`[IRRIGATION_RS485] Команда полива с объемом ${volume} мл успешно отправлена устройству ID=${device.id}`);
    return result;
  } catch (error) {
    logger.error(`[IRRIGATION_RS485] Ошибка при запуске полива с объемом ${volume} мл для устройства ID=${device.id}: ${error.message}`);
    throw error;
  }
};

/**
 * Получение статуса системы полива
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 * @returns {Promise<Object>} - Статус устройства
 */
const getStatus = async (device, interfaceInfo) => {
  logger.info(`[IRRIGATION_RS485] Запрос статуса системы полива ID=${device.id}`);
  
  try {
    // Отправляем команду запроса статуса 'S'
    const rawStatus = await sendCommand(device, interfaceInfo, 'S');
    
    // Получаем скорость потока из параметров устройства
    const flowRate = device.performance || 600; // мл/мин (10 мл/сек как в скетче)
    
    // Формируем объект статуса с данными, полученными от устройства
    const status = {
      is_active: rawStatus.pump_state,            // Состояние вкл/выкл
      current_volume: rawStatus.current_volume || 0,  // Текущий объем полива
      total_volume: rawStatus.total_volume || 0,      // Общий объем в литрах
      daily_volume: rawStatus.daily_volume || 0,      // Объем за день в мл
      last_volume: rawStatus.last_volume || 0,        // Объем последнего полива в мл
      device_address: interfaceInfo.config.device_address, // Адрес устройства
      interface_type: interfaceInfo.type,         // Тип интерфейса
      flow_rate: flowRate,                        // Производительность из конфигурации устройства
      requested_at: new Date().toISOString()      // Время запроса статуса
    };
    
    logger.info(`[IRRIGATION_RS485] Получен статус системы полива ID=${device.id}: ` +
                `${status.is_active ? 'ВКЛ' : 'ВЫКЛ'}, текущий объем: ${status.current_volume} мл, ` +
                `объем за день: ${status.daily_volume} мл, последний объем: ${status.last_volume} мл`);
    
    return status;
  } catch (error) {
    logger.error(`[IRRIGATION_RS485] Ошибка при запросе статуса системы полива ID=${device.id}: ${error.message}`);
    throw error;
  }
};

module.exports = {
  turnOn,
  turnOff,
  waterVolume,
  getStatus
};