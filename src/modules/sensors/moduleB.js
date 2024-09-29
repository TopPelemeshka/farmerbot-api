// src/modules/sensors/moduleB.js

const SerialPort = require('serialport');
const Readline = require('@serialport/parser-readline');

/**
 * Асинхронная функция для получения данных с датчика через RS485.
 * @param {Object} device - Объект конфигурации устройства.
 * @param {string} device.portPath - Путь к последовательному порту (например, '/dev/ttyS0' или 'COM3').
 * @param {number} [device.baudRate=115200] - Скорость передачи данных.
 * @returns {Promise<Object>} Объект с температурой и влажностью.
 */
const getData = async (device) => {
  return new Promise((resolve, reject) => {
    // Создание экземпляра последовательного порта
    const port = new SerialPort(device.portPath, {
      baudRate: device.baudRate || 115200, // Скорость передачи данных
      dataBits: 8,
      parity: 'none',
      stopBits: 1,
      flowControl: false,
      autoOpen: false, // Отключаем автоматическое открытие порта
    });

    // Создание парсера для разбора входящих данных построчно
    const parser = port.pipe(new Readline({ delimiter: '\r\n' }));

    // Обработчик ошибок порта
    port.on('error', (err) => {
      console.error(`Ошибка порта ${device.portPath}:`, err.message);
      reject(new Error(`Ошибка порта: ${err.message}`));
    });

    // Обработчик открытия порта
    port.on('open', () => {
      console.log(`Последовательный порт открыт: ${device.portPath}`);

      // Если ваш датчик требует отправки команды для запроса данных, сделайте это здесь
      // Пример: отправка команды для запроса данных
      // Замените эту команду на соответствующую вашему датчику
      const command = 'GET_DATA\n'; // Пример команды, измените по необходимости

      port.write(command, (err) => {
        if (err) {
          console.error('Ошибка при отправке команды:', err.message);
          reject(new Error(`Ошибка при отправке команды: ${err.message}`));
          port.close();
        } else {
          console.log('Команда для запроса данных отправлена.');
        }
      });
    });

    // Обработчик полученных данных
    parser.on('data', (data) => {
      console.log(`Сырые данные с датчика: ${data}`);

      // Закрываем порт после получения данных
      port.close((err) => {
        if (err) {
          console.error('Ошибка при закрытии порта:', err.message);
          // Не отклоняем промис здесь, так как данные уже получены
        }
      });

      // Парсинг данных
      // Предполагается, что данные приходят в формате "влажность температура"
      const values = data.trim().split(' ');

      if (values.length >= 2) {
        const humidity = parseFloat(values[0]); // Первое число - влажность
        const temperature = parseFloat(values[1]); // Второе число - температура

        if (!isNaN(humidity) && !isNaN(temperature)) {
          resolve({
            temperature,
            humidity,
          });
        } else {
          console.error('Ошибка: получены неверные данные.');
          reject(new Error('Получены неверные данные от датчика.'));
        }
      } else {
        console.error('Ошибка: недостаточно данных.');
        reject(new Error('Недостаточно данных от датчика.'));
      }
    });

    // Открытие порта
    port.open((err) => {
      if (err) {
        console.error(`Не удалось открыть порт ${device.portPath}:`, err.message);
        reject(new Error(`Не удалось открыть порт: ${err.message}`));
      }
    });

    // Таймаут для ожидания данных (например, 5 секунд)
    setTimeout(() => {
      if (port.isOpen) {
        console.error('Таймаут: не удалось получить данные от датчика.');
        port.close();
        reject(new Error('Таймаут: не удалось получить данные от датчика.'));
      }
    }, 5000); // 5000 миллисекунд = 5 секунд
  });
};

module.exports = {
  getData,
};
