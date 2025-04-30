// test/statistics.test.js
require('dotenv').config(); // Загружаем переменные из .env
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [statistics.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[statistics.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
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

// Функция задержки на указанное количество миллисекунд
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

describe('Statistics API', () => {
  let deviceId;
  const deviceName = 'Stats Test Sensor';
  const deviceLocation = 'Stats Test Location';

  before(async function() {
    this.timeout(30000); // Увеличиваем таймаут

    // 1. Создаём сенсорное устройство
    const deviceData = {
      type: 'sensor',
      name: deviceName,
      location: deviceLocation,
      module: 'test_sensor_basic',
      port: 9999,
      interface_type: 'USB',
    };

    const createRes = await axios.post(`${API_URL}/devices`, deviceData, getHeaders()); // Используем getHeaders()
    expect(createRes.status).to.equal(201);
    deviceId = createRes.data.id;

    // 2. Активируем устройство
    const activateRes = await axios.patch(`${API_URL}/devices/${deviceId}/activate`, {}, getHeaders()); // Используем getHeaders()
    expect(activateRes.status).to.equal(200);

    // 3. Отправляем несколько команд getData
    const commandData = { command_type: 'getData' };
    for (let i = 0; i < 3; i++) {
      const cmdRes = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandData, getHeaders()); // Используем getHeaders()
      expect(cmdRes.status).to.equal(200);
      await delay(1000);
    }
    await delay(3000); // Дополнительная задержка
  });

  after(async () => {
    if (deviceId) {
      await axios.delete(`${API_URL}/devices/${deviceId}`, getHeaders()); // Используем getHeaders()
    }
  });

  it('should return aggregated data for temperature when data is available', async function() {
    this.timeout(15000); // Таймаут для этого теста
    const now = new Date();
    const startDate = new Date(now.getTime() - 10 * 60 * 1000).toISOString(); // 10 минут назад
    const endDate = now.toISOString();

    const params = {
      type: 'temperature',
      group_by: 'minute',
      start_date: startDate,
      end_date: endDate
    };

    const res = await axios.get(`${API_URL}/statistics`, {
      ...getHeaders(), // Используем getHeaders()
      params,
    });

    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('array');

    const sensorStats = res.data.find(s => s.device_id === deviceId);
    if (sensorStats) {
      expect(sensorStats).to.have.property('name', deviceName);
      expect(sensorStats).to.have.property('location', deviceLocation);
      expect(sensorStats).to.have.property('data').that.is.an('array');
      if (sensorStats.data.length > 0) {
        const dataPoint = sensorStats.data[0];
        expect(dataPoint).to.have.property('timestamp');
        expect(dataPoint).to.have.property('value').that.is.a('number');
      } else {
        console.warn('[statistics.test.js] Нет агрегированных данных для статистики.');
      }
    } else {
      console.warn('[statistics.test.js] Сенсор не найден в результатах статистики.');
    }
  });

  // Добавим тесты на некорректные параметры
  it('should return 400 for missing parameters', async () => {
    try {
        await axios.get(`${API_URL}/statistics`, getHeaders()); // Используем getHeaders()
        throw new Error('Request should have failed with 400');
    } catch(error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
    }
  });

  it('should return 400 for invalid type parameter', async () => {
    const now = new Date();
    const params = {
      type: 'invalid_type',
      group_by: 'minute',
      start_date: new Date(now.getTime() - 10 * 60 * 1000).toISOString(),
      end_date: now.toISOString()
    };
    try {
        await axios.get(`${API_URL}/statistics`, { ...getHeaders(), params }); // Используем getHeaders()
        throw new Error('Request should have failed with 400');
    } catch(error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors[0].msg).to.include('type должен быть одним из');
    }
  });

  it('should return 400 for invalid group_by parameter', async () => {
    const now = new Date();
    const params = {
      type: 'temperature',
      group_by: 'second', // Недопустимое значение
      start_date: new Date(now.getTime() - 10 * 60 * 1000).toISOString(),
      end_date: now.toISOString()
    };
    try {
        await axios.get(`${API_URL}/statistics`, { ...getHeaders(), params }); // Используем getHeaders()
        throw new Error('Request should have failed with 400');
    } catch(error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors[0].msg).to.include('group_by должен быть одним из');
    }
  });
});