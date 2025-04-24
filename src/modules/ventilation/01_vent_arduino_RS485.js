// src/modules/ventilation/moduleRS485.js

const { SerialPort } = require('serialport');
const logger = require('../../utils/logger');

/**
 * Отправка команды на устройство вентиляции через RS-485
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения
 * @param {string} command - Команда для отправки ('0', '1', 'Pxx', 'S')
 * @returns {Promise<Object>} - Результат выполнения команды
 */
const sendCommand = async (device, interfaceInfo, command) => {
  return new Promise((resolve, reject) => {
    // Проверяем тип интерфейса
    if (interfaceInfo.type !== 'RS485') {
      return reject(new Error(`Интерфейс ${interfaceInfo.type} не поддерживается для moduleRS485. Требуется RS485.`));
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
    const timeout = interfaceInfo.global_config.timeout || 1000;

    logger.info(`[VENTILATION_RS485] Подключение к порту ${portName} со скоростью ${baudRate} бод для устройства с адресом ${deviceAddress}`);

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
        logger.error(`[VENTILATION_RS485] Ошибка последовательного порта: ${err.message}`);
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
          logger.error(`[VENTILATION_RS485] Не удалось открыть порт ${portName}: ${err.message}`);
          return reject(err);
        }

        logger.info(`[VENTILATION_RS485] Порт ${portName} открыт успешно.`);

        // Формируем сообщение для отправки
        const message = Buffer.from([deviceAddress, ...command.split('').map(c => c.charCodeAt(0))]);
        
        logger.info(`[VENTILATION_RS485] Отправка команды "${command}" на устройство ${deviceAddress} (${message.toString('hex')})`);

        // Настраиваем ожидание ответа (4 байта: адрес, статус, состояние, мощность)
        port.once('data', (response) => {
          responseReceived = true;
          clearTimeout(responseTimeout);

          if (response.length < 4) {
            port.close();
            logger.error(`[VENTILATION_RS485] Получен некорректный ответ: ${response.toString('hex')}`);
            return reject(new Error('Некорректный формат ответа'));
          }

          // Разбор ответа
          const receivedAddress = response[0];
          const receivedStatus = String.fromCharCode(response[1]);
          const ventilationState = String.fromCharCode(response[2]) === '1'; // '1' = вкл, '0' = выкл
          const ventilationPower = response[3]; // Мощность как число от 0 до 100

          // Проверка адреса устройства
          if (receivedAddress !== deviceAddress) {
            port.close();
            logger.error(`[VENTILATION_RS485] Ответ получен от другого устройства: ${receivedAddress}`);
            return reject(new Error(`Ответ получен от другого устройства (адрес: ${receivedAddress})`));
          }

          // Закрываем порт
          port.close((err) => {
            if (err) {
              logger.warn(`[VENTILATION_RS485] Ошибка при закрытии порта: ${err.message}`);
            } else {
              logger.info(`[VENTILATION_RS485] Порт ${portName} закрыт`);
            }
          });

          // Анализируем статус ответа
          if (receivedStatus === 'K') {
            logger.info(`[VENTILATION_RS485] Команда выполнена успешно. Состояние: ${ventilationState ? 'ВКЛ' : 'ВЫКЛ'}, Мощность: ${ventilationPower}%`);
            
            resolve({
              status: 'OK',
              state: ventilationState,
              power: ventilationPower
            });
          } else {
            logger.error(`[VENTILATION_RS485] Устройство сообщило об ошибке: ${receivedStatus}`);
            
            reject(new Error(`Ошибка устройства: ${receivedStatus}`));
          }
        });

        // Отправляем команду
        port.write(message, (err) => {
          if (err) {
            clearTimeout(responseTimeout);
            port.close();
            logger.error(`[VENTILATION_RS485] Ошибка при отправке команды: ${err.message}`);
            reject(err);
          }
          
          // Принудительно отправляем буфер
          port.drain((err) => {
            if (err) {
              logger.warn(`[VENTILATION_RS485] Ошибка при drain: ${err.message}`);
            }
            logger.info('[VENTILATION_RS485] Команда отправлена успешно');
          });
        });
      });
    } catch (error) {
      logger.error(`[VENTILATION_RS485] Ошибка: ${error.message}`);
      reject(error);
    }
  });
};

/**
 * Включение вентиляции с указанной мощностью
 * @param {Object} device - Устройство из базы данных
 * @param {number} power - Мощность вентиляции в процентах (0-100)
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 * @returns {Promise<Object>} - Результат выполнения команды
 */
const turnOn = async (device, power = 100, interfaceInfo) => {
  // Ограничиваем мощность от 0 до 100
  power = Math.max(0, Math.min(100, power));
  
  logger.info(`[VENTILATION_RS485] Включение вентиляции ID=${device.id} с мощностью ${power}%`);
  
  // Если мощность 100%, используем команду '1', иначе используем 'Pxx'
  const command = power === 100 ? '1' : `P${power.toString().padStart(2, '0')}`;
  
  try {
    // Отправляем команду
    const result = await sendCommand(device, interfaceInfo, command);
    
    // Проверяем статус через 2 секунды
    setTimeout(async () => {
      try {
        const status = await sendCommand(device, interfaceInfo, 'S');
        
        if (!status.state) {
          logger.error(`[VENTILATION_RS485] Вентиляция ID=${device.id} не включилась после команды`);
        } else {
          logger.info(`[VENTILATION_RS485] Вентиляция ID=${device.id} успешно включена, текущая мощность: ${status.power}%`);
        }
      } catch (error) {
        logger.error(`[VENTILATION_RS485] Ошибка при проверке статуса вентиляции ID=${device.id}: ${error.message}`);
      }
    }, 2000);
    
    return result;
  } catch (error) {
    logger.error(`[VENTILATION_RS485] Ошибка при включении вентиляции ID=${device.id}: ${error.message}`);
    throw error;
  }
};

/**
 * Выключение вентиляции
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 * @returns {Promise<Object>} - Результат выполнения команды
 */
const turnOff = async (device, interfaceInfo) => {
  logger.info(`[VENTILATION_RS485] Выключение вентиляции ID=${device.id}`);
  
  try {
    // Отправляем команду выключения '0'
    const result = await sendCommand(device, interfaceInfo, '0');
    
    // Проверяем статус через 2 секунды
    setTimeout(async () => {
      try {
        const status = await sendCommand(device, interfaceInfo, 'S');
        
        if (status.state) {
          logger.error(`[VENTILATION_RS485] Вентиляция ID=${device.id} не выключилась после команды`);
        } else {
          logger.info(`[VENTILATION_RS485] Вентиляция ID=${device.id} успешно выключена`);
        }
      } catch (error) {
        logger.error(`[VENTILATION_RS485] Ошибка при проверке статуса вентиляции ID=${device.id}: ${error.message}`);
      }
    }, 2000);
    
    return result;
  } catch (error) {
    logger.error(`[VENTILATION_RS485] Ошибка при выключении вентиляции ID=${device.id}: ${error.message}`);
    throw error;
  }
};

/**
 * Получение статуса вентиляции
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 * @returns {Promise<Object>} - Статус устройства
 */
const getStatus = async (device, interfaceInfo) => {
  logger.info(`[VENTILATION_RS485] Запрос статуса вентиляции ID=${device.id}`);
  
  try {
    // Отправляем команду запроса статуса 'S'
    const rawStatus = await sendCommand(device, interfaceInfo, 'S');
    
    // Проверяем наличие параметра performance для расчета rpm
    let fanRpm = null;
    if (device.performance) {
      // Расчет фактических оборотов вентилятора на основе мощности и максимального значения performance
      // performance - это обороты при 100% мощности
      fanRpm = Math.round((device.performance * rawStatus.power) / 100);
    }
    
    // Формируем объект статуса только с реальными данными или точно вычисляемыми значениями
    const status = {
      is_active: rawStatus.state,           // Состояние вкл/выкл, получено от устройства
      power: rawStatus.power,               // Мощность в процентах, получено от устройства
      device_address: interfaceInfo.config.device_address, // Адрес устройства из конфигурации
      interface_type: interfaceInfo.type,   // Тип интерфейса из конфигурации
      max_rpm: device.performance,          // Максимальные обороты из конфигурации устройства
      current_rpm: fanRpm,                  // Текущие обороты, рассчитаны на основе мощности и max_rpm
      requested_at: new Date().toISOString() // Время запроса статуса
    };
    
    logger.info(`[VENTILATION_RS485] Текущий статус вентиляции ID=${device.id}: ${status.is_active ? 'ВКЛ' : 'ВЫКЛ'}, мощность: ${status.power}%, обороты: ${status.current_rpm || 'не определены'}`);
    
    return status;
  } catch (error) {
    logger.error(`[VENTILATION_RS485] Ошибка при запросе статуса вентиляции ID=${device.id}: ${error.message}`);
    throw error;
  }
};

module.exports = {
  turnOn,
  turnOff,
  getStatus
};