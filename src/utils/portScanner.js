// src/utils/portScanner.js

const { SerialPort } = require('serialport');
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const logger = require('./logger');
const os = require('os');

/**
 * Получение списка доступных COM-портов
 * @returns {Promise<Array>} - Список доступных COM-портов
 */
const getSerialPorts = async () => {
  try {
    const ports = await SerialPort.list();
    return ports.map(port => ({
      path: port.path,
      manufacturer: port.manufacturer || 'Неизвестно',
      serialNumber: port.serialNumber || 'Неизвестно',
      pnpId: port.pnpId || 'Неизвестно',
      vendorId: port.vendorId || 'Неизвестно',
      productId: port.productId || 'Неизвестно',
      interface_type: 'COM'
    }));
  } catch (error) {
    logger.error(`Ошибка при получении списка COM-портов: ${error.message}`);
    return [];
  }
};

/**
 * Получение списка USB устройств (Windows)
 * @returns {Promise<Array>} - Список USB устройств
 */
const getUsbDevicesWindows = () => {
  return new Promise((resolve, reject) => {
    exec('wmic path Win32_USBControllerDevice get Dependent /value', (error, stdout) => {
      if (error) {
        logger.error(`Ошибка при получении списка USB устройств: ${error.message}`);
        return resolve([]);
      }

      const devices = [];
      const deviceLines = stdout.split('\n')
        .filter(line => line.trim().startsWith('Dependent='))
        .map(line => line.trim().substring(10));

      deviceLines.forEach(line => {
        const match = line.match(/"([^"]+)"/);
        if (match && match[1]) {
          const devicePath = match[1].replace(/\\\\/g, '\\');
          devices.push({
            path: devicePath,
            interface_type: 'USB'
          });
        }
      });

      resolve(devices);
    });
  });
};

/**
 * Получение списка USB устройств (Linux)
 * @returns {Promise<Array>} - Список USB устройств
 */
const getUsbDevicesLinux = () => {
  return new Promise((resolve, reject) => {
    exec('lsusb', (error, stdout) => {
      if (error) {
        logger.error(`Ошибка при получении списка USB устройств: ${error.message}`);
        return resolve([]);
      }

      const devices = [];
      const lines = stdout.split('\n').filter(line => line.trim());

      lines.forEach(line => {
        // Формат строки: "Bus 001 Device 002: ID 1234:5678 Device Name"
        const match = line.match(/Bus\s+(\d+)\s+Device\s+(\d+):\s+ID\s+([0-9a-f]+):([0-9a-f]+)\s+(.*)/i);
        if (match) {
          devices.push({
            bus: match[1],
            device: match[2],
            vendorId: match[3],
            productId: match[4],
            name: match[5] || 'Неизвестно',
            path: `/dev/bus/usb/${match[1]}/${match[2]}`,
            interface_type: 'USB'
          });
        }
      });

      resolve(devices);
    });
  });
};

/**
 * Проверка на наличие камеры Raspberry Pi
 * @returns {Promise<boolean>} - Наличие камеры Raspberry Pi
 */
const checkRaspberryPiCamera = () => {
  return new Promise((resolve) => {
    // Проверяем, запущена ли система на Raspberry Pi
    if (os.platform() !== 'linux' || !fs.existsSync('/proc/device-tree/model')) {
      return resolve(false);
    }

    // Проверяем модель устройства
    fs.readFile('/proc/device-tree/model', 'utf8', (err, data) => {
      if (err || !data.includes('Raspberry Pi')) {
        return resolve(false);
      }

      // Проверяем наличие устройства камеры
      fs.access('/dev/video0', fs.constants.F_OK, (err) => {
        if (err) {
          // Проверяем альтернативный путь для CSI-камеры
          fs.access('/dev/vchiq', fs.constants.F_OK, (err) => {
            resolve(!err);
          });
        } else {
          resolve(true);
        }
      });
    });
  });
};

/**
 * Получение списка доступных GPIO пинов для Raspberry Pi
 * @returns {Promise<Array>} - Список доступных GPIO пинов
 */
const getGpioPins = () => {
  return new Promise((resolve) => {
    // Проверяем, запущена ли система на Raspberry Pi
    if (os.platform() !== 'linux' || !fs.existsSync('/proc/device-tree/model')) {
      return resolve([]);
    }

    fs.readFile('/proc/device-tree/model', 'utf8', (err, data) => {
      if (err || !data.includes('Raspberry Pi')) {
        return resolve([]);
      }

      // Для Raspberry Pi доступны GPIO пины от 2 до 27
      const pins = [];
      for (let i = 2; i <= 27; i++) {
        pins.push({
          pin: i,
          path: `/sys/class/gpio/gpio${i}`,
          interface_type: 'GPIO'
        });
      }

      resolve(pins);
    });
  });
};

/**
 * Получение списка доступных I2C устройств
 * @returns {Promise<Array>} - Список доступных I2C устройств
 */
const getI2cDevices = () => {
  return new Promise((resolve) => {
    if (os.platform() !== 'linux') {
      return resolve([]);
    }

    exec('i2cdetect -l', (error, stdout) => {
      if (error) {
        logger.error(`Ошибка при получении списка I2C устройств: ${error.message}`);
        return resolve([]);
      }

      const devices = [];
      const lines = stdout.split('\n').filter(line => line.trim());

      lines.forEach(line => {
        const match = line.match(/i2c-(\d+)\s+(\S+)\s+(.*)/);
        if (match) {
          devices.push({
            bus: match[1],
            name: match[2],
            description: match[3],
            path: `/dev/i2c-${match[1]}`,
            interface_type: 'I2C'
          });
        }
      });

      resolve(devices);
    });
  });
};

/**
 * Получение списка видеоустройств (камер)
 * @returns {Promise<Array>} - Список видеоустройств
 */
const getVideoDevices = () => {
  return new Promise((resolve) => {
    if (os.platform() === 'linux') {
      // На Linux проверяем устройства /dev/video*
      fs.readdir('/dev', (err, files) => {
        if (err) {
          logger.error(`Ошибка при чтении директории /dev: ${err.message}`);
          return resolve([]);
        }

        const videoDevices = files
          .filter(file => file.match(/^video\d+$/))
          .map(file => ({
            path: `/dev/${file}`,
            name: `Видеоустройство ${file}`,
            interface_type: 'USB'
          }));

        resolve(videoDevices);
      });
    } else if (os.platform() === 'win32') {
      // На Windows используем WMI для получения видеоустройств
      exec('wmic path Win32_PnPEntity where "PNPClass=\'Image\'" get Caption,DeviceID /format:list', (error, stdout) => {
        if (error) {
          logger.error(`Ошибка при получении списка видеоустройств: ${error.message}`);
          return resolve([]);
        }

        const devices = [];
        const lines = stdout.split('\n').filter(line => line.trim());

        let currentDevice = {};
        lines.forEach(line => {
          if (line.startsWith('Caption=')) {
            currentDevice.name = line.substring(8).trim();
          } else if (line.startsWith('DeviceID=')) {
            currentDevice.path = line.substring(9).trim();
            if (currentDevice.name) {
              currentDevice.interface_type = 'USB';
              devices.push({ ...currentDevice });
              currentDevice = {};
            }
          }
        });

        resolve(devices);
      });
    } else {
      resolve([]);
    }
  });
};

/**
 * Получение списка всех доступных портов и устройств
 * @returns {Promise<Object>} - Объект с группированными устройствами по типу интерфейса
 */
const getAllPorts = async () => {
  try {
    const serialPorts = await getSerialPorts();
    
    // Выбираем соответствующую функцию в зависимости от ОС
    const usbDevices = os.platform() === 'win32' 
      ? await getUsbDevicesWindows() 
      : await getUsbDevicesLinux();
    
    const videoPorts = await getVideoDevices();
    const hasRaspberryPiCamera = await checkRaspberryPiCamera();
    const gpioPins = await getGpioPins();
    const i2cDevices = await getI2cDevices();

    // Группируем устройства по типу интерфейса
    const result = {
      COM: serialPorts,
      USB: usbDevices,
      Camera: videoPorts,
      GPIO: gpioPins,
      I2C: i2cDevices,
      RaspberryPiCamera: hasRaspberryPiCamera ? [{ path: 'raspicam', interface_type: 'RaspberryPiCamera', name: 'Raspberry Pi Camera Module' }] : []
    };

    return result;
  } catch (error) {
    logger.error(`Ошибка при получении списка портов: ${error.message}`);
    return {};
  }
};

/**
 * Получение занятых портов из базы данных
 * @returns {Promise<Array>} - Список занятых портов
 */
const getOccupiedPorts = async () => {
  try {
    const Device = require('../models/device');
    const devices = await Device.findAll({
      attributes: ['id', 'name', 'port', 'interface_type', 'interface_config']
    });

    // Подготавливаем список занятых портов с информацией об устройстве
    return devices.map(device => {
      let portInfo = {
        id: device.id,
        name: device.name,
        port: device.port,
        interface_type: device.interface_type
      };

      // Добавляем дополнительную информацию в зависимости от типа интерфейса
      if (device.interface_type === 'COM' && device.interface_config?.com_port) {
        portInfo.path = device.interface_config.com_port;
      } else if (device.interface_type === 'GPIO') {
        portInfo.pin = device.port;
      } else if (device.interface_type === 'I2C' && device.interface_config?.i2c_address) {
        portInfo.address = device.interface_config.i2c_address;
      } else if (device.interface_type === 'SPI' && device.interface_config?.spi_device) {
        portInfo.device = device.interface_config.spi_device;
      } else if (device.interface_type === 'Bluetooth' && device.interface_config?.mac_address) {
        portInfo.mac = device.interface_config.mac_address;
      } else if (device.interface_type === 'WiFi' && device.interface_config?.ip_address) {
        portInfo.ip = device.interface_config.ip_address;
      }

      return portInfo;
    });
  } catch (error) {
    logger.error(`Ошибка при получении списка занятых портов: ${error.message}`);
    return [];
  }
};

module.exports = {
  getAllPorts,
  getOccupiedPorts,
  getSerialPorts,
  getVideoDevices,
  checkRaspberryPiCamera
};