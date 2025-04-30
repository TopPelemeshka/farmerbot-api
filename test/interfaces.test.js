// test/interfaces.test.js
require('dotenv').config(); // Загружаем переменные из .env
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [interfaces.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
    return defaultKeys;
  }
  const keys = { ...defaultKeys };
  const pairs = apiKeysEnv.split(',');
  pairs.forEach(pair => {
    const [key, role] = pair.split(':').map(s => s.trim());
    if (key && role && (role === 'admin' || role === 'management' || role === 'read_only')) {
      keys[role] = key;
    }
  });
  console.log(`[interfaces.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}..., Management: ${keys.management.substring(0, 4)}..., ReadOnly: ${keys.read_only.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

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
      expect(res.data).to.have.property('USB');
      expect(res.data).to.have.property('COM');
      expect(res.data).to.have.property('RS485');
      expect(res.data).to.have.property('GPIO');
      expect(res.data).to.have.property('I2C');
      expect(res.data).to.have.property('WiFi');
      expect(res.data).to.have.property('Other');
      expect(res.data).to.have.property('RaspberryPiCamera');
      expect(res.data).to.have.property('Bluetooth');
      expect(res.data).to.have.property('SPI');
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
    const createdDeviceIds = [];

    after(async function() { // Добавляем function для this.timeout
      this.timeout(15000); // Увеличиваем таймаут для очистки
      console.log('[Cleanup interfaces.test.js] Ожидание перед удалением устройства...');
      await new Promise(resolve => setTimeout(resolve, 2000)); // Пауза перед удалением

      for (const id of createdDeviceIds) {
        try {
          await axios.delete(`${API_URL}/devices/${id}`, getHeaders(ADMIN_KEY));
          console.log(`[Cleanup interfaces.test.js] Устройство ID=${id} успешно удалено`);
        } catch (error) {
          if (!error.response || error.response.status !== 404) {
             console.error(`[Cleanup interfaces.test.js] Ошибка при удалении устройства ID=${id}:`, error.message);
          }
        }
      }
    });

    it('should create a device with USB interface', async () => {
      const deviceData = { type: 'sensor', name: 'Test USB Sensor Interface', location: 'Test Location', module: 'test_sensor_basic', port: null, interface_type: 'USB', interface_config: {} };
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data.id).to.be.a('string'); // Проверка что ID вернулся
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with COM interface', async () => {
      const deviceData = { type: 'lamp', name: 'Test COM Lamp Interface', location: 'Test Location', module: 'test_lamp_basic', port: 1, interface_type: 'COM', interface_config: { com_port: 'COM3', baud_rate: 9600 }, performance: 1500 };
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data.id).to.be.a('string');
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with RS485 interface', async () => {
      const deviceData = { type: 'irrigation', name: 'Test RS485 Irrigation Interface', location: 'Test Location', module: 'test_irrigation_basic', port: 2, interface_type: 'RS485', interface_config: { device_address: 5, protocol: 'modbus' }, performance: 2000 };
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data.id).to.be.a('string');
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with GPIO interface', async () => {
      const deviceData = { type: 'ventilation', name: 'Test GPIO Ventilation Interface', location: 'Test Location', module: 'test_ventilation_basic', interface_type: 'GPIO', interface_config: { gpio_pin: 18, pin_mode: 'output' }, performance: 1200 };
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data.id).to.be.a('string');
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with I2C interface', async () => {
      const deviceData = { type: 'sensor', name: 'Test I2C Sensor Interface', location: 'Test Location', module: 'test_sensor_basic', interface_type: 'I2C', interface_config: { i2c_address: '0x76', i2c_bus: 1 } };
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data.id).to.be.a('string');
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with WiFi interface', async () => {
      const deviceData = { type: 'camera', name: 'Test WiFi Camera Interface', location: 'Test Location', module: 'test_camera_basic', interface_type: 'WiFi', interface_config: { ip_address: '192.168.1.100', port: 80, protocol: 'http' } };
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data.id).to.be.a('string');
      createdDeviceIds.push(res.data.id);
    });

    it('should create a device with Other interface', async () => {
      const deviceData = { type: 'lamp', name: 'Test Custom Interface Lamp', location: 'Test Location', module: 'test_lamp_basic', port: 3, interface_type: 'Other', interface_config: { custom_config: { protocol: 'custom', params: { delay: 100, mode: 'advanced' } } }, performance: 1000 };
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data.id).to.be.a('string');
      createdDeviceIds.push(res.data.id);
    });

    // --- ИСПРАВЛЕННЫЙ ТЕСТ (Финальная версия) ---
    it('should fail to create a device with missing required interface config (RS485)', async () => {
      const deviceData = {
        type: 'sensor',
        name: 'Test Invalid RS485 Sensor',
        location: 'Test Location',
        module: 'test_sensor_basic',
        interface_type: 'RS485',
        interface_config: {
          protocol: 'modbus' // Отсутствует device_address
        }
      };

      try {
        await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('message', 'Ошибка валидации конфигурации интерфейса');
        expect(error.response.data).to.have.property('errors').to.be.an('array');

        const expectedErrorMessage = 'Для интерфейса RS485 обязательно указать адрес устройства.'; // Без точки

        console.log('Ошибки валидации интерфейса:', JSON.stringify(error.response.data.errors, null, 2));

        // --- ИЗМЕНЕНИЕ: Используем chai.expect().to.include() ---
        expect(error.response.data.errors, `Expected errors array to include "${expectedErrorMessage}"`).to.include(expectedErrorMessage);
        // ---
      }
    });
    // --- КОНЕЦ ИСПРАВЛЕННОГО ТЕСТА ---

  });
});