// src/modules/ventilation/vent_arduino_RS485.js

const { SerialPort } = require('serialport');
const logger = require('../../utils/logger');

// --- Вспомогательная функция для взаимодействия с портом (обновленная) ---
const sendCommandToDevice = async (device, interfaceInfo, command) => {
  return new Promise((resolve, reject) => {
    if (interfaceInfo.type !== 'RS485') {
      return reject(new Error(`Интерфейс ${interfaceInfo.type} не поддерживается. Требуется RS485.`));
    }
    const portName = interfaceInfo.global_config?.adapter_port;
    if (!portName) return reject(new Error('Не указан порт адаптера RS-485'));
    const deviceAddress = interfaceInfo.config?.device_address;
    if (!deviceAddress) return reject(new Error('Не указан адрес устройства'));

    const baudRate = interfaceInfo.global_config?.baud_rate || 9600;
    const timeout = interfaceInfo.global_config?.timeout || 1000; // Уменьшен таймаут по умолчанию
    const portOptions = {
        path: portName,
        baudRate,
        dataBits: interfaceInfo.global_config?.data_bits || 8,
        parity: interfaceInfo.global_config?.parity || 'none',
        stopBits: interfaceInfo.global_config?.stop_bits || 1,
        autoOpen: false
    };

    logger.info(`[VENT_RS485] Связь с ${portName} (Адрес: ${deviceAddress}, Команда: ${command.charAt(0)})`);
    const port = new SerialPort(portOptions);
    let responseBuffer = Buffer.alloc(0);
    let responseReceived = false;
    let connectionEstablished = false;
    let isPortOpen = false; // Флаг

    // Функция для безопасного закрытия порта
    const closePortIfNeeded = (context) => {
        if (isPortOpen && port.isOpen) {
            port.close((closeErr) => {
                if (closeErr) logger.warn(`[VENT_RS485] Ошибка при закрытии порта (${context}): ${closeErr.message}`);
                else logger.debug(`[VENT_RS485] Порт закрыт (${context}).`);
                isPortOpen = false;
            });
        } else if (isPortOpen && !port.isOpen) {
            isPortOpen = false;
        }
    };

    const responseTimeout = setTimeout(() => {
      if (!responseReceived) {
        logger.warn(`[VENT_RS485] Таймаут ожидания ответа от устройства ${deviceAddress}`);
        closePortIfNeeded('timeout');
        reject(new Error(`Таймаут ожидания ответа от устройства ${deviceAddress}`));
      }
    }, timeout);

    port.on('error', (err) => {
      clearTimeout(responseTimeout);
      logger.error(`[VENT_RS485] Ошибка порта ${portName}: ${err.message}`);
      isPortOpen = false;
      reject(err);
    });

    port.open((err) => {
      if (err) {
        clearTimeout(responseTimeout);
        logger.error(`[VENT_RS485] Не удалось открыть порт ${portName}: ${err.message}`);
        return reject(err);
      }
      isPortOpen = true;
      connectionEstablished = true;
      logger.info(`[VENT_RS485] Порт ${portName} открыт.`);

      const expectedLength = 4; // Ожидаем 4 байта: адрес, статус, состояние, мощность

      port.on('data', (data) => {
        responseBuffer = Buffer.concat([responseBuffer, data]);
        if (responseBuffer.length >= expectedLength) {
          responseReceived = true;
          clearTimeout(responseTimeout);
          closePortIfNeeded('data received'); // Закрываем порт

          if (responseBuffer[0] !== deviceAddress) {
            logger.error(`[VENT_RS485] Ответ от другого устройства: ${responseBuffer[0]}`);
            return reject(new Error(`Ответ от другого устройства (адрес: ${responseBuffer[0]})`));
          }

          const receivedStatus = String.fromCharCode(responseBuffer[1]);
          if (receivedStatus !== 'K') {
            logger.error(`[VENT_RS485] Устройство ${deviceAddress} ошибка: ${receivedStatus}`);
            return reject(new Error(`Ошибка устройства: ${receivedStatus}`));
          }

          const ventilationState = String.fromCharCode(responseBuffer[2]) === '1';
          const ventilationPower = responseBuffer[3]; // Мощность 0-100

          const result = {
              success: true,
              state: ventilationState,
              power: ventilationPower
          };
          logger.info(`[VENT_RS485] Ответ получен: ${JSON.stringify(result)}`);
          resolve(result);
        }
      });

      // Формируем сообщение для отправки
      let message;
      if (command.charAt(0) === 'P') {
          // Команда Pxx, где xx - мощность 00-99
          const powerValue = parseInt(command.substring(1), 10);
          // Форматируем мощность в строку из двух символов (e.g., "05", "50", "99")
          const powerString = powerValue.toString().padStart(2, '0');
          // Получаем ASCII коды для каждого символа строки мощности
          const powerDigit1Ascii = powerString.charCodeAt(0);
          const powerDigit2Ascii = powerString.charCodeAt(1);
          // Arduino ожидает: адрес + 'P' + ASCII цифры 1 + ASCII цифры 2
          message = Buffer.from([deviceAddress, 'P'.charCodeAt(0), powerDigit1Ascii, powerDigit2Ascii]);
          // --- КОНЕЦ ИСПРАВЛЕНИЯ ---

          logger.info(`[VENT_RS485] Отправка команды P с мощностью ${powerValue}% (Строка: ${powerString}, Байты: ${message.toString('hex')})`); // Добавлено логирование байт
      } else {
          // Команды '0', '1', 'S'
          message = Buffer.from([deviceAddress, command.charCodeAt(0)]);
          logger.info(`[VENT_RS485] Отправка команды ${command.charAt(0)} (Байты: ${message.toString('hex')})`); // Добавлено логирование байт
      }


      port.write(message, (writeErr) => {
        if (writeErr) {
          clearTimeout(responseTimeout);
          logger.error(`[VENT_RS485] Ошибка отправки: ${writeErr.message}`);
          closePortIfNeeded('write error');
          return reject(writeErr);
        }
        port.drain((drainErr) => {
           if (drainErr) logger.warn(`[VENT_RS485] Ошибка drain: ${drainErr.message}`);
           logger.info(`[VENT_RS485] Команда ${command.charAt(0)} отправлена.`);
        });
      });
    });
     // Доп. проверка открытия порта
     setTimeout(() => {
         if (!connectionEstablished && !isPortOpen) {
             clearTimeout(responseTimeout);
             logger.error(`[VENT_RS485] Порт ${portName} не открылся за 5 секунд.`);
             reject(new Error(`Не удалось открыть порт ${portName}`));
         }
     }, 5000);
  });
};

// --- Обработчики команд (остаются без изменений) ---

const turnOnHandler = async (device, parameters, interfaceInfo) => {
  let power = parameters?.power ?? 100;
  power = Math.max(0, Math.min(100, power)); // Ограничение 0-100
  logger.info(`[VENT_RS485] Включение вентиляции ID=${device.id} с мощностью ${power}%`);

  // Формируем строку команды: '1' для 100% или 'Pxx' (с двумя цифрами) для < 100%
  const commandString = power === 100 ? '1' : `P${power.toString().padStart(2, '0')}`;
  // Вызываем sendCommandToDevice с этой строкой
  const result = await sendCommandToDevice(device, interfaceInfo, commandString);
  return { success: true, state: { is_active: result.state, power: result.power } };
};

const turnOffHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[VENT_RS485] Выключение вентиляции ID=${device.id}`);
  const result = await sendCommandToDevice(device, interfaceInfo, '0');
  return { success: true, state: { is_active: result.state, power: result.power } };
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[VENT_RS485] Запрос статуса вентиляции ID=${device.id}`);
  const rawStatus = await sendCommandToDevice(device, interfaceInfo, 'S');

  let fanRpm = null;
  if (device.performance && rawStatus.state) {
    // Расчет RPM на основе мощности и performance (max RPM)
    fanRpm = Math.round((device.performance * rawStatus.power) / 100);
  }

  return {
    is_active: rawStatus.state,
    power: rawStatus.power,
    current_rpm: fanRpm,
    max_rpm: device.performance || null,
    device_address: interfaceInfo.config?.device_address,
    interface_type: interfaceInfo.type
  };
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Модуль для управления системой вентиляции через RS-485. Поддерживает команды включения (1), выключения (0), установки мощности (Pxx) и запроса статуса (S).",
  dataFields: [
    { name: 'is_active', type: 'boolean', description: 'Состояние вентиляции (Вкл/Выкл)' }, // из getStatus
    { name: 'state', type: 'boolean', description: 'Состояние вентиляции (Вкл/Выкл, из ответа команды)' }, // из ответа команды
    { name: 'power', type: 'number', description: 'Текущая мощность вентиляции', unit: '%' },
    { name: 'current_rpm', type: 'number', description: 'Текущие обороты (расчетные)', unit: 'RPM' },
    { name: 'max_rpm', type: 'number', description: 'Максимальные обороты (из performance)', unit: 'RPM' }
  ],
  commands: {
    turnOn: {
      description: "Включает вентиляцию. Можно указать мощность.",
      parameters: [
        { name: "power", type: "number", description: "Мощность в процентах (0-100)", required: false, default: 100 }
      ],
      handler: turnOnHandler
    },
    turnOff: {
      description: "Выключает вентиляцию.",
      parameters: [],
      handler: turnOffHandler
    },
    getStatus: {
      description: "Получает текущий статус вентиляции (включена/выключена, мощность, обороты).",
      parameters: [],
      handler: getStatusHandler
    }
  }
};