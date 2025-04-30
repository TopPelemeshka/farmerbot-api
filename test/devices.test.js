// test/devices.test.js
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
    console.warn('WARN [devices.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[devices.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

// Вспомогательная функция для получения заголовков
function getHeaders(apiKey = ADMIN_KEY) { // Используем ADMIN_KEY по умолчанию
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

describe('Devices API - Activation/Deactivation', () => {
  let createdDeviceId;

  // Создание устройства перед тестами
  before(async () => {
    const deviceData = {
      type: 'lamp',
      name: 'Test Lamp Activation', // Уникальное имя
      location: 'Test Location',
      module: 'test_lamp_basic',
      port: 1234,
      interface_type: 'USB',
      performance: 1500,
    };

    const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders()); // Используем getHeaders()
    expect(res.status).to.equal(201);
    expect(res.data).to.have.property('id');
    createdDeviceId = res.data.id;
  });

  // Тест активации устройства
  describe('PATCH /devices/{id}/activate', () => {
    it('should activate the device', async () => {
      const response = await axios.patch(
        `${API_URL}/devices/${createdDeviceId}/activate`,
        {},
        getHeaders() // Используем getHeaders()
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('device');
      expect(response.data.device).to.have.property('is_active', true);
      expect(response.data).to.have.property('message', 'Устройство активировано.');
    });
  });

  // Тест деактивации устройства
  describe('PATCH /devices/{id}/deactivate', () => {
    it('should deactivate the device', async () => {
      // Сначала активируем, чтобы убедиться, что деактивация работает
      await axios.patch(`${API_URL}/devices/${createdDeviceId}/activate`, {}, getHeaders());

      const response = await axios.patch(
        `${API_URL}/devices/${createdDeviceId}/deactivate`,
        {},
        getHeaders() // Используем getHeaders()
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('device');
      expect(response.data.device).to.have.property('is_active', false);
      expect(response.data).to.have.property('message', 'Устройство деактивировано.');
    });
  });

  // Очистка после тестов
  after(async () => {
    if (createdDeviceId) {
       await axios.delete(`${API_URL}/devices/${createdDeviceId}`, getHeaders()); // Используем getHeaders()
    }
  });
});