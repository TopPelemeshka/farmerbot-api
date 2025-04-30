// test/getDevices.test.js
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
    console.warn('WARN [getDevices.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[getDevices.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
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

describe('GET /devices', () => {
  let testDeviceId;

  // Создание устройства перед тестами
  before(async () => {
    const deviceData = {
      type: 'sensor',
      name: 'Test Sensor For Get', // Уникальное имя
      location: 'Test Location',
      module: 'test_sensor_basic',
      port: 5678,
      interface_type: 'USB',
      // performance: 2000, // Не требуется для sensor
    };

    const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders()); // Используем getHeaders()
    expect(res.status).to.equal(201);
    expect(res.data).to.have.property('id');
    testDeviceId = res.data.id;
  });

  it('should retrieve all devices', async () => {
    const response = await axios.get(`${API_URL}/devices`, getHeaders()); // Используем getHeaders()

    expect(response.status).to.equal(200);
    expect(response.data).to.be.an('array');
    expect(response.data.length).to.be.at.least(1);

    // Проверяем, что созданное устройство присутствует в списке
    const device = response.data.find((d) => d.id === testDeviceId);
    expect(device).to.exist;
    expect(device).to.have.property('name', 'Test Sensor For Get');
  });

  // Очистка после тестов
  after(async () => {
    if (testDeviceId) {
      await axios.delete(`${API_URL}/devices/${testDeviceId}`, getHeaders()); // Используем getHeaders()
    }
  });
});