// test/interfaces.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';
const ADMIN_KEY = 'cucumber';
const READ_ONLY_KEY = 'pumpkin';
const MANAGEMENT_KEY = 'sunflower';

function getHeaders(apiKey) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

describe('Interfaces API', () => {
  // Тест получения списка доступных интерфейсов
  describe('GET /devices/interfaces', () => {
    it('should return available interfaces for admin', async () => {
      const res = await axios.get(`${API_URL}/devices/interfaces`, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(200);
      expect(res.data).to.be.an('object');
      
      // Проверяем наличие ключевых интерфейсов
      expect(res.data).to.have.property('USB');
      expect(res.data).to.have.property('COM');
      expect(res.data).to.have.property('RS485');
      expect(res.data).to.have.property('GPIO');
      expect(res.data).to.have.property('I2C');
      expect(res.data).to.have.property('WiFi');
      expect(res.data).to.have.property('Other');
      
      // Проверяем структуру данных интерфейса
      const usbInterface = res.data.USB;
      expect(usbInterface).to.have.property('description');
      expect(usbInterface).to.have.property('hasPort');
      expect(usbInterface).to.have.property('configFields').that.is.an('array');
    });

    it('should return available interfaces for read_only', async () => {
      const res = await axios.get(`${API_URL}/devices/interfaces`, getHeaders(READ_ONLY_KEY));
      expect(res.status).to.equal(200);
      expect(res.data).to.be.an('object');
    });

    it('should return available interfaces for management', async () => {
      const res = await axios.get(`${API_URL}/devices/interfaces`, getHeaders(MANAGEMENT_KEY));
      expect(res.status).to.equal(200);
      expect(res.data).to.be.an('object');
    });
  });

  // Тест создания устройства с различными интерфейсами
  describe('POST /devices with different interfaces', () => {
    // Массив для хранения созданных устройств (для последующего удаления)
    const createdDeviceIds = [];

    after(async () => {
      // Удаляем все устройства, созданные в тестах
      for (const id of createdDeviceIds) {
        try {
          await axios.delete(`${API_URL}/devices/${id}`, getHeaders(ADMIN_KEY));
          console.log(`Устройство ID=${id} успешно удалено`);
        } catch (error) {
          console.error(`Ошибка при удалении устройства ID=${id}:`, error.message);
        }
      }
    });

    it('should create a device with USB interface', async () => {
      const deviceData = {
        type: 'sensor',
        name: 'Test USB Sensor',
        location: 'Test Location',
        module: 'test_sensor_basic',
        port: null, // порт не требуется для USB
        interface_type: 'USB',
        interface_config: {} // конфигурация не требуется для USB
      };

      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data).to.have.property('id');
      expect(res.data).to.have.property('interface_type', 'USB');
      
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with COM interface', async () => {
      const deviceData = {
        type: 'lamp',
        name: 'Test COM Lamp',
        location: 'Test Location',
        module: 'test_lamp_basic',
        port: 1, // порт Arduino
        interface_type: 'COM',
        interface_config: {
          com_port: 'COM3',
          baud_rate: 9600
        },
        performance: 1500
      };

      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data).to.have.property('id');
      expect(res.data).to.have.property('interface_type', 'COM');
      expect(res.data).to.have.property('interface_config');
      expect(res.data.interface_config).to.have.property('com_port', 'COM3');
      expect(res.data.interface_config).to.have.property('baud_rate', 9600);
      
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with RS485 interface', async () => {
      const deviceData = {
        type: 'irrigation',
        name: 'Test RS485 Irrigation',
        location: 'Test Location',
        module: 'test_irrigation_basic',
        port: 2, // порт на устройстве
        interface_type: 'RS485',
        interface_config: {
          device_address: 5,
          protocol: 'modbus'
        },
        performance: 2000
      };

      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data).to.have.property('id');
      expect(res.data).to.have.property('interface_type', 'RS485');
      expect(res.data).to.have.property('interface_config');
      expect(res.data.interface_config).to.have.property('device_address', 5);
      
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with GPIO interface', async () => {
      const deviceData = {
        type: 'ventilation',
        name: 'Test GPIO Ventilation',
        location: 'Test Location',
        module: 'test_ventilation_basic',
        interface_type: 'GPIO',
        interface_config: {
          gpio_pin: 18,
          pin_mode: 'output'
        },
        performance: 1200
      };

      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data).to.have.property('id');
      expect(res.data).to.have.property('interface_type', 'GPIO');
      expect(res.data.interface_config).to.have.property('gpio_pin', 18);
      createdDeviceIds.push(res.data.id);
    });
    
    it('should create a device with I2C interface', async () => {
      const deviceData = {
        type: 'sensor',
        name: 'Test I2C Sensor',
        location: 'Test Location',
        module: 'test_sensor_basic',
        interface_type: 'I2C',
        interface_config: {
          i2c_address: '0x76',
          i2c_bus: 1
        }
      };

      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data).to.have.property('id');
      expect(res.data).to.have.property('interface_type', 'I2C');
      expect(res.data).to.have.property('interface_config');
      expect(res.data.interface_config).to.have.property('i2c_address', '0x76');
      
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with WiFi interface', async () => {
      const deviceData = {
        type: 'camera',
        name: 'Test WiFi Camera',
        location: 'Test Location',
        module: 'test_camera_basic',
        interface_type: 'WiFi',
        interface_config: {
          ip_address: '192.168.1.100',
          port: 80,
          protocol: 'http'
        }
      };

      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data).to.have.property('id');
      expect(res.data).to.have.property('interface_type', 'WiFi');
      expect(res.data).to.have.property('interface_config');
      expect(res.data.interface_config).to.have.property('ip_address', '192.168.1.100');
      
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with Other interface', async () => {
      const deviceData = {
        type: 'lamp',
        name: 'Test Custom Interface Lamp',
        location: 'Test Location',
        module: 'test_lamp_basic',
        port: 3, // опциональный порт
        interface_type: 'Other',
        interface_config: {
          custom_config: {
            protocol: 'custom',
            params: {
              delay: 100,
              mode: 'advanced'
            }
          }
        },
        performance: 1000
      };

      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data).to.have.property('id');
      expect(res.data).to.have.property('interface_type', 'Other');
      expect(res.data).to.have.property('interface_config');
      expect(res.data.interface_config).to.have.property('custom_config');
      
      createdDeviceIds.push(res.data.id);
    });

    it('should fail to create a device with missing required interface config', async () => {
      const deviceData = {
        type: 'sensor',
        name: 'Test Invalid RS485 Sensor',
        location: 'Test Location',
        module: 'test_sensor_basic',
        interface_type: 'RS485',
        interface_config: {
          // отсутствует обязательный параметр device_address
          protocol: 'modbus'
        }
      };

      try {
        await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors').to.be.an('array');
        // Или можем проверить только статус и не углубляться в структуру ошибки
        // expect(error.response.data.message).to.match(/Для интерфейса RS485 обязательно указать адрес устройства/);
      }
    });
  });
});