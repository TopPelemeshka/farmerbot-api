// src/modules/sensor/arduino_dht.js

const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
const logger = require('../../utils/logger');

// --- Вспомогательная функция для взаимодействия с портом (обновленная) ---
const communicateWithArduino = (portName, baudRate, timeoutDuration = 10000) => {
    return new Promise((resolve, reject) => {
        logger.info(`[ARDUINO_DHT] Попытка связи с портом ${portName} со скоростью ${baudRate} бод.`);
        const port = new SerialPort({ path: portName, baudRate, autoOpen: false });
        const parser = port.pipe(new ReadlineParser({ delimiter: '\r\n' }));
        let responseReceived = false;
        let connectionEstablished = false;
        let isPortOpen = false; // Флаг для отслеживания, был ли порт открыт

        // Функция для безопасного закрытия порта
        const closePortIfNeeded = (context) => {
            if (isPortOpen && port.isOpen) {
                port.close((closeErr) => {
                    if (closeErr) {
                        logger.warn(`[ARDUINO_DHT] Ошибка при закрытии порта (${context}): ${closeErr.message}`);
                    } else {
                        logger.debug(`[ARDUINO_DHT] Порт закрыт (${context}).`);
                    }
                    isPortOpen = false; // Сбрасываем флаг после попытки закрытия
                });
            } else if (isPortOpen && !port.isOpen) {
                // Если флаг установлен, но порт уже закрыт (например, из-за ошибки), просто сбрасываем флаг
                isPortOpen = false;
            }
        };

        const timeout = setTimeout(() => {
            if (!responseReceived) {
                logger.warn(`[ARDUINO_DHT] Таймаут ожидания ответа от Arduino (${portName}).`);
                closePortIfNeeded('timeout');
                reject(new Error(`Таймаут ожидания ответа от Arduino (${portName})`));
            }
        }, timeoutDuration);

        port.on('error', (err) => {
            clearTimeout(timeout);
            logger.error(`[ARDUINO_DHT] Ошибка порта ${portName}: ${err.message}`);
            isPortOpen = false; // Сбрасываем флаг, т.к. произошла ошибка с портом
            // Не вызываем closePortIfNeeded, так как порт сам перешел в состояние ошибки/закрытия
            reject(err);
        });

        port.open((err) => {
            if (err) {
                clearTimeout(timeout);
                logger.error(`[ARDUINO_DHT] Не удалось открыть порт ${portName}: ${err.message}`);
                // Порт не открылся, isPortOpen остается false
                return reject(err);
            }
            isPortOpen = true; // Устанавливаем флаг после успешного открытия
            connectionEstablished = true;
            logger.info(`[ARDUINO_DHT] Порт ${portName} открыт успешно.`);

            parser.once('data', (data) => {
                responseReceived = true;
                clearTimeout(timeout);
                logger.info(`[ARDUINO_DHT] Получены данные: ${data}`);
                closePortIfNeeded('data received'); // Закрываем порт после получения данных

                try {
                    const sensorData = JSON.parse(data);
                    resolve(sensorData);
                } catch (parseError) {
                    logger.error(`[ARDUINO_DHT] Ошибка парсинга JSON: ${parseError.message}`);
                    reject(new Error('Неверный формат ответа от Arduino'));
                }
            });

            // Даем Arduino время на инициализацию
            setTimeout(() => {
                 if (!port.isOpen) { // Проверяем, не закрылся ли порт из-за ошибки
                     logger.warn(`[ARDUINO_DHT] Порт ${portName} закрылся перед отправкой команды.`);
                     clearTimeout(timeout);
                     return reject(new Error(`Порт ${portName} закрылся перед отправкой команды`));
                 }
                port.flush((flushErr) => {
                    if (flushErr) {
                         logger.warn(`[ARDUINO_DHT] Ошибка при очистке буфера: ${flushErr.message}`);
                    }
                    logger.info('[ARDUINO_DHT] Отправка команды GET_DATA...');
                    port.write('GET_DATA\n', (writeErr) => {
                        if (writeErr) {
                            clearTimeout(timeout);
                            logger.error(`[ARDUINO_DHT] Ошибка отправки команды: ${writeErr.message}`);
                            closePortIfNeeded('write error');
                            return reject(writeErr);
                        }
                        port.drain((drainErr) => {
                            if (drainErr) logger.warn(`[ARDUINO_DHT] Ошибка при drain: ${drainErr.message}`);
                            logger.info('[ARDUINO_DHT] Команда GET_DATA отправлена.');
                        });
                    });
                });
            }, 2000); // Задержка 2 секунды
        });

        // Дополнительная проверка, если порт не открылся
        setTimeout(() => {
            if (!connectionEstablished && !isPortOpen) {
                clearTimeout(timeout);
                logger.error(`[ARDUINO_DHT] Не удалось установить соединение с портом ${portName} за 5 секунд.`);
                reject(new Error(`Не удалось открыть порт ${portName}`));
            }
        }, 5000);
    });
};


// --- Обработчики команд (остаются без изменений) ---

const getDataHandler = async (device, parameters, interfaceInfo) => {
  if (interfaceInfo.type !== 'COM' && interfaceInfo.type !== 'USB') {
    throw new Error(`Несовместимый тип интерфейса: ${interfaceInfo.type}. Требуется COM или USB.`);
  }
  const portName = interfaceInfo.config?.com_port;
  if (!portName) {
    throw new Error('Не указан COM-порт в конфигурации интерфейса.');
  }
  const baudRate = interfaceInfo.config?.baud_rate || 9600;

  try {
    const data = await communicateWithArduino(portName, baudRate);
    // Проверяем, что вернулся объект с нужными полями
    if (typeof data === 'object' && data !== null && data.temperature !== undefined && data.humidity !== undefined) {
        return {
          temperature: data.temperature,
          humidity: data.humidity
        };
    } else {
        logger.error(`[ARDUINO_DHT] Получен некорректный формат данных: ${JSON.stringify(data)}`);
        throw new Error('Некорректный формат данных от Arduino');
    }
  } catch (error) {
    logger.error(`[ARDUINO_DHT] Ошибка при получении данных с ${portName}: ${error.message}`);
    throw error; // Пробрасываем ошибку выше
  }
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
  if (interfaceInfo.type !== 'COM' && interfaceInfo.type !== 'USB') {
    throw new Error(`Несовместимый тип интерфейса: ${interfaceInfo.type}. Требуется COM или USB.`);
  }
  const portName = interfaceInfo.config?.com_port;
   if (!portName) {
    throw new Error('Не указан COM-порт в конфигурации интерфейса.');
  }
  const baudRate = interfaceInfo.config?.baud_rate || 9600;

  try {
    // Попытка получить данные - это и будет проверка статуса
    await communicateWithArduino(portName, baudRate, 5000); // Уменьшенный таймаут для проверки статуса
    logger.info(`[ARDUINO_DHT] Проверка статуса для ${portName}: Успешно.`);
    return {
        is_available: true,
        status: 'OK',
        interface_type: interfaceInfo.type,
        port: portName
    };
  } catch (error) {
    logger.warn(`[ARDUINO_DHT] Проверка статуса для ${portName}: Ошибка - ${error.message}`);
    return {
        is_available: false,
        status: `Error: ${error.message}`,
        interface_type: interfaceInfo.type,
        port: portName
    };
  }
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Модуль для работы с датчиком температуры и влажности DHT (DHT11, DHT22), подключенным к Arduino по USB/COM-порту. Arduino должен отправлять JSON вида {'temperature': 25.5, 'humidity': 60.2} в ответ на команду 'GET_DATA\\n'.",
  dataFields: [
    { name: 'temperature', type: 'number', description: 'Температура воздуха', unit: '°C' },
    { name: 'humidity', type: 'number', description: 'Относительная влажность воздуха', unit: '%' },
    { name: 'is_available', type: 'boolean', description: 'Доступность датчика (из getStatus)' },
    { name: 'status', type: 'string', description: 'Текстовый статус (из getStatus)' }
  ],
  commands: {
    getData: {
      description: "Получает данные температуры и влажности с датчика DHT через Arduino.",
      parameters: [],
      handler: getDataHandler
    },
    getStatus: {
      description: "Проверяет доступность Arduino и датчика DHT, отправляя тестовый запрос данных.",
      parameters: [],
      handler: getStatusHandler
    }
  }
};