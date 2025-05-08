// src/modules/irrigation/irrigation_arduino_rs485.js

const { SerialPort } = require('serialport');
const logger = require('../../utils/logger');

// --- Вспомогательная функция для взаимодействия с портом (обновленная) ---
const sendCommandToDevice = async (device, interfaceInfo, command) => {
  return new Promise((resolve, reject) => {
    if (interfaceInfo.type !== 'RS485') {
      return reject(new Error(`Интерфейс ${interfaceInfo.type} не поддерживается для этого модуля. Требуется RS485.`));
    }
    const portName = interfaceInfo.global_config?.adapter_port;
    if (!portName) return reject(new Error('Не указан порт адаптера RS-485'));
    const deviceAddress = interfaceInfo.config?.device_address;
    if (!deviceAddress) return reject(new Error('Не указан адрес устройства'));

    const baudRate = interfaceInfo.global_config?.baud_rate || 9600;
    const timeout = interfaceInfo.global_config?.timeout || 2000;
    const portOptions = {
        path: portName,
        baudRate,
        dataBits: interfaceInfo.global_config?.data_bits || 8,
        parity: interfaceInfo.global_config?.parity || 'none',
        stopBits: interfaceInfo.global_config?.stop_bits || 1,
        autoOpen: false
    };

    logger.info(`[IRRIGATION_RS485] Связь с ${portName} (Адрес: ${deviceAddress}, Команда: ${command.charAt(0)})`);
    const port = new SerialPort(portOptions);
    let responseBuffer = Buffer.alloc(0);
    let responseReceived = false;
    let connectionEstablished = false;
    let isPortOpen = false; // Флаг

    // Функция для безопасного закрытия порта
    const closePortIfNeeded = (context) => {
        if (isPortOpen && port.isOpen) {
            port.close((closeErr) => {
                if (closeErr) logger.warn(`[IRRIGATION_RS485] Ошибка при закрытии порта (${context}): ${closeErr.message}`);
                else logger.debug(`[IRRIGATION_RS485] Порт закрыт (${context}).`);
                isPortOpen = false;
            });
        } else if (isPortOpen && !port.isOpen) {
            isPortOpen = false;
        }
    };

    const responseTimeout = setTimeout(() => {
      if (!responseReceived) {
        logger.warn(`[IRRIGATION_RS485] Таймаут ожидания ответа от устройства ${deviceAddress}`);
        closePortIfNeeded('timeout');
        reject(new Error(`Таймаут ожидания ответа от устройства ${deviceAddress}`));
      }
    }, timeout);

    port.on('error', (err) => {
      clearTimeout(responseTimeout);
      logger.error(`[IRRIGATION_RS485] Ошибка порта ${portName}: ${err.message}`);
      isPortOpen = false;
      reject(err);
    });

    port.open((err) => {
      if (err) {
        clearTimeout(responseTimeout);
        logger.error(`[IRRIGATION_RS485] Не удалось открыть порт ${portName}: ${err.message}`);
        return reject(err);
      }
      isPortOpen = true;
      connectionEstablished = true;
      logger.info(`[IRRIGATION_RS485] Порт ${portName} открыт.`);

      const expectedLength = command.charAt(0) === 'S' ? 12 : 4;

      port.on('data', (data) => {
        responseBuffer = Buffer.concat([responseBuffer, data]);
        if (responseBuffer.length >= expectedLength || responseBuffer.length > 20) { // Добавлено > 20 для страховки
          responseReceived = true;
          clearTimeout(responseTimeout);
          closePortIfNeeded('data received'); // Закрываем порт сразу после получения достаточного ответа

          if (responseBuffer.length < 4 || responseBuffer[0] !== deviceAddress) {
            logger.error(`[IRRIGATION_RS485] Некорректный ответ: ${responseBuffer.toString('hex')}`);
            return reject(new Error('Некорректный ответ от устройства'));
          }

          const receivedStatus = String.fromCharCode(responseBuffer[1]);
          if (receivedStatus !== 'K') {
             logger.error(`[IRRIGATION_RS485] Устройство ${deviceAddress} сообщило об ошибке: ${receivedStatus}`);
             return reject(new Error(`Ошибка устройства: ${receivedStatus}`));
          }

          const pumpState = String.fromCharCode(responseBuffer[2]) === '1';
          let result = { success: true, pump_state: pumpState };

          if (command.charAt(0) === 'S' && responseBuffer.length >= 12) {
              const curVol = (responseBuffer[3] << 8) | responseBuffer[4];
              const totalVol = (responseBuffer[5] << 8) | responseBuffer[6];
              const dailyVol = (responseBuffer[7] << 8) | responseBuffer[8];
              const lastVol = (responseBuffer[9] << 8) | responseBuffer[10];
              result = { ...result, current_volume: curVol, total_volume: totalVol, daily_volume: dailyVol, last_volume: lastVol };
              logger.info(`[IRRIGATION_RS485] Статус получен: ${JSON.stringify(result)}`);
          } else if (responseBuffer.length >= 4) {
              result.current_volume = responseBuffer[3]; // Обычно 0 для команд 0/1/W
              logger.info(`[IRRIGATION_RS485] Команда ${command.charAt(0)} выполнена. Состояние: ${pumpState}`);
          }
          resolve(result);
        }
      });

      let message;
      if (command.charAt(0) === 'W') {
        const volume = parseInt(command.substring(1), 10);
        const volumeHigh = (volume >> 8) & 0xFF;
        const volumeLow = volume & 0xFF;
        message = Buffer.from([deviceAddress, 'W'.charCodeAt(0), volumeHigh, volumeLow]);
        logger.info(`[IRRIGATION_RS485] Отправка команды W с объемом ${volume} мл`);
      } else {
        message = Buffer.from([deviceAddress, command.charCodeAt(0)]);
        logger.info(`[IRRIGATION_RS485] Отправка команды ${command.charAt(0)}`);
      }

      port.write(message, (writeErr) => {
        if (writeErr) {
          clearTimeout(responseTimeout);
          logger.error(`[IRRIGATION_RS485] Ошибка отправки: ${writeErr.message}`);
          closePortIfNeeded('write error');
          return reject(writeErr);
        }
        port.drain((drainErr) => {
           if (drainErr) logger.warn(`[IRRIGATION_RS485] Ошибка drain: ${drainErr.message}`);
           logger.info(`[IRRIGATION_RS485] Команда ${command.charAt(0)} отправлена.`);
        });
      });
    });
     // Доп. проверка открытия порта
     setTimeout(() => {
         if (!connectionEstablished && !isPortOpen) {
             clearTimeout(responseTimeout);
             logger.error(`[IRRIGATION_RS485] Порт ${portName} не открылся за 5 секунд.`);
             reject(new Error(`Не удалось открыть порт ${portName}`));
         }
     }, 5000);
  });
};

// --- Обработчики команд (остаются без изменений) ---

const turnOnHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[IRRIGATION_RS485] Включение системы полива ID=${device.id}`);
  const result = await sendCommandToDevice(device, interfaceInfo, '1');
  return { success: true, state: { is_active: result.pump_state } };
};

const turnOffHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[IRRIGATION_RS485] Выключение системы полива ID=${device.id}`);
  const result = await sendCommandToDevice(device, interfaceInfo, '0');
  return { success: true, state: { is_active: result.pump_state } };
};

const waterVolumeHandler = async (device, parameters, interfaceInfo) => {
  const volume = parameters?.volume;
  if (!volume || typeof volume !== 'number' || volume <= 0) {
    throw new Error('Необходим параметр "volume" (положительное число).');
  }
  const safeVolume = Math.min(volume, 65535); // Ограничение объема
  logger.info(`[IRRIGATION_RS485] Запуск полива с объемом ${safeVolume} мл для ID=${device.id}`);
  const result = await sendCommandToDevice(device, interfaceInfo, `W${safeVolume}`);
  return { success: true, message: `Команда полива ${safeVolume} мл отправлена`, state: { is_active: result.pump_state, watering_volume: safeVolume } };
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
  logger.info(`[IRRIGATION_RS485] Запрос статуса системы полива ID=${device.id}`);
  const rawStatus = await sendCommandToDevice(device, interfaceInfo, 'S');
  const flowRate = device.performance || 600; // мл/мин

  return {
    is_active: rawStatus.pump_state,
    current_volume: rawStatus.current_volume,
    total_volume: rawStatus.total_volume,
    daily_volume: rawStatus.daily_volume,
    last_volume: rawStatus.last_volume,
    flow_rate: flowRate,
    device_address: interfaceInfo.config?.device_address,
    interface_type: interfaceInfo.type
  };
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Модуль для управления системой полива на базе Arduino, подключенной через RS-485. Поддерживает включение/выключение, полив заданным объемом и запрос статуса (включая объемы).",
  dataFields: [
    { name: 'is_active', type: 'boolean', description: 'Состояние насоса (Вкл/Выкл)' }, // из getStatus
    { name: 'pump_state', type: 'boolean', description: 'Состояние насоса (Вкл/Выкл, из ответа на команду)' }, // из ответа команды
    { name: 'current_volume', type: 'number', description: 'Текущий объем в последнем цикле полива', unit: 'мл' },
    { name: 'total_volume', type: 'number', description: 'Общий объем полива за все время', unit: 'мл' },
    { name: 'daily_volume', type: 'number', description: 'Общий объем полива за сегодня', unit: 'мл' },
    { name: 'last_volume', type: 'number', description: 'Объем последнего выполненного полива', unit: 'мл' },
    { name: 'flow_rate', type: 'number', description: 'Производительность насоса (из настроек)', unit: 'мл/мин' },
    { name: 'watering_volume', type: 'number', description: 'Заданный объем для команды waterVolume', unit: 'мл' } // из ответа waterVolume
  ],
  commands: {
    turnOn: {
      description: "Включает насос системы полива.",
      parameters: [],
      handler: turnOnHandler
    },
    turnOff: {
      description: "Выключает насос системы полива.",
      parameters: [],
      handler: turnOffHandler
    },
    waterVolume: {
      description: "Запускает полив заданным объемом воды (1-65535 мл).",
      parameters: [
        { name: "volume", type: "number", description: "Объем воды в миллилитрах (1-65535)", required: true }
      ],
      handler: waterVolumeHandler
    },
    getStatus: {
      description: "Получает текущий статус системы полива, включая состояние насоса и статистику по объемам.",
      parameters: [],
      handler: getStatusHandler
    }
  }
};