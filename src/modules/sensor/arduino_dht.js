// src/modules/sensor/arduino_dht.js

const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
const logger = require('../../utils/logger');

/**
 * Получение данных с датчика температуры и влажности на Arduino
 * @param {Object} device - Устройство из базы данных
 * @param {Object} interfaceInfo - Информация об интерфейсе подключения устройства
 * @returns {Promise<Object>} - Объект с данными температуры и влажности
 */
const getData = async (device, interfaceInfo) => {
  return new Promise((resolve, reject) => {
    try {
      // Проверяем тип интерфейса
      if (interfaceInfo.type !== 'COM' && interfaceInfo.type !== 'USB') {
        throw new Error(`Несовместимый тип интерфейса: ${interfaceInfo.type}. Требуется COM или USB.`);
      }

      // Получаем порт из конфигурации (например, 'COM3' для Windows или '/dev/ttyUSB0' для Linux)
      const portName = interfaceInfo.config.com_port;
      if (!portName) {
        throw new Error('Не указан COM-порт в конфигурации интерфейса.');
      }

      // Скорость передачи данных (совпадает с настройкой в скетче Arduino)
      const baudRate = interfaceInfo.config.baud_rate || 9600;

      logger.info(`[ARDUINO_DHT] Подключение к порту ${portName} со скоростью ${baudRate} бод.`);

      // Создаем экземпляр SerialPort
      const port = new SerialPort({ 
        path: portName, 
        baudRate: baudRate,
        dataBits: interfaceInfo.config.data_bits || 8,
        parity: interfaceInfo.config.parity || 'none',
        stopBits: interfaceInfo.config.stop_bits || 1,
        autoOpen: false
      });

      // Создаем парсер для чтения строк
      const parser = port.pipe(new ReadlineParser({ delimiter: '\r\n' }));

      // Обработка ошибок
      port.on('error', (err) => {
        logger.error(`[ARDUINO_DHT] Ошибка последовательного порта: ${err.message}`);
        reject(err);
      });

      // Флаг для отслеживания, был ли получен ответ
      let responseReceived = false;
      
      // Таймаут для ожидания ответа (10 секунд - увеличен с 5 до 10)
      const timeout = setTimeout(() => {
        if (!responseReceived) {
          port.close();
          reject(new Error(`Таймаут ожидания ответа от Arduino (${portName})`));
        }
      }, 10000);

      // Открытие порта
      port.open((err) => {
        if (err) {
          clearTimeout(timeout);
          logger.error(`[ARDUINO_DHT] Не удалось открыть порт ${portName}: ${err.message}`);
          return reject(err);
        }

        logger.info(`[ARDUINO_DHT] Порт ${portName} открыт успешно.`);
        
        // Обработка полученных данных
        parser.on('data', (data) => {
          try {
            logger.info(`[ARDUINO_DHT] Получены данные: ${data}`);
            
            // Парсим JSON ответ от Arduino
            const sensorData = JSON.parse(data);
            
            // Отмечаем, что ответ получен
            responseReceived = true;
            
            // Очищаем таймаут
            clearTimeout(timeout);
            
            // Закрываем порт
            port.close((err) => {
              if (err) {
                logger.warn(`[ARDUINO_DHT] Ошибка при закрытии порта: ${err.message}`);
              } else {
                logger.info(`[ARDUINO_DHT] Порт ${portName} закрыт.`);
              }
            });
            
            // Возвращаем данные
            resolve({
              temperature: sensorData.temperature,
              humidity: sensorData.humidity
            });
          } catch (error) {
            logger.error(`[ARDUINO_DHT] Ошибка обработки данных: ${error.message}`);
            reject(error);
          }
        });

        // Сначала ждем 2 секунды для инициализации Arduino (вместо 500 мс)
        setTimeout(() => {
          // Очищаем входной буфер (аналог reset_input_buffer в Python)
          port.flush((flushErr) => {
            if (flushErr) {
              logger.warn(`[ARDUINO_DHT] Ошибка при очистке буфера: ${flushErr.message}`);
            }
            
            // Отправляем команду для запроса данных
            logger.info('[ARDUINO_DHT] Отправка команды на получение данных...');
            
            // Используем метод для отправки команды в виде буфера, добавляя символ новой строки
            port.write(Buffer.from('GET_DATA\n'), (err) => {
              if (err) {
                clearTimeout(timeout);
                logger.error(`[ARDUINO_DHT] Ошибка отправки команды: ${err.message}`);
                reject(err);
              }
              
              // Принудительно отправляем буфер
              port.drain((drainErr) => {
                if (drainErr) {
                  logger.warn(`[ARDUINO_DHT] Ошибка при drain: ${drainErr.message}`);
                }
                logger.info('[ARDUINO_DHT] Команда отправлена успешно.');
              });
            });
          });
        }, 2000); // Увеличено с 500 мс до 2000 мс (2 секунды, как в Python)
      });
    } catch (error) {
      logger.error(`[ARDUINO_DHT] Ошибка: ${error.message}`);
      reject(error);
    }
  });
};

module.exports = {
  getData,
};