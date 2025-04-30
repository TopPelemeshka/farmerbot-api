// test/errorHandling.test.js
require('dotenv').config();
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
    console.warn('WARN [errorHandling.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[errorHandling.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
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
    // Важно: не пробрасывать ошибки axios по умолчанию, чтобы проверять статус
    validateStatus: function (status) {
      return status >= 200 && status < 500; // Принимаем все статусы < 500
    },
     timeout: 10000 // Таймаут для запросов
  };
}

describe('API Error Handling', function() {
  this.timeout(15000); // Общий таймаут

  let testDeviceId = null;

  before(async function() {
    this.timeout(15000);
    // Создаем одно устройство для тестов, где нужен ID
    const deviceData = { type: 'sensor', name: `Error Handling Sensor ${Date.now()}`, location: 'Errors', module: 'test_sensor_basic', interface_type: 'USB' };
    try {
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
      if (res.status === 201) {
        testDeviceId = res.data.id;
        console.log(`[Error Handling Setup] Создано тестовое устройство: ${testDeviceId}`);
      } else {
         console.error("[Error Handling Setup] Не удалось создать тестовое устройство:", res.status, res.data);
      }
    } catch (e) {
       console.error("[Error Handling Setup] Исключение при создании устройства:", e.message);
    }
  });

  after(async function() {
    this.timeout(10000);
    if (testDeviceId) {
      try {
        await axios.delete(`${API_URL}/devices/${testDeviceId}`, getHeaders(ADMIN_KEY));
        console.log(`[Error Handling Cleanup] Удалено тестовое устройство: ${testDeviceId}`);
      } catch (e) {
        console.warn(`[Error Handling Cleanup] Не удалось удалить устройство ${testDeviceId}: ${e.message}`);
      }
    }
  });

  // --- 400 Bad Request ---
  it('should return 400 for invalid UUID in path parameter', async () => {
    const res = await axios.get(`${API_URL}/devices/invalid-uuid/status`, getHeaders(ADMIN_KEY));
    expect(res.status).to.equal(400);
    expect(res.data).to.have.property('errors').that.is.an('array');
    expect(res.data.errors[0].msg).to.include('должен быть валидным UUID');
  });

  it('should return 400 for invalid request body (POST /devices)', async () => {
    const invalidDeviceData = { type: 'invalid-type', name: 'Bad Device' }; // Не хватает полей, неверный тип
    const res = await axios.post(`${API_URL}/devices`, invalidDeviceData, getHeaders(ADMIN_KEY));
    expect(res.status).to.equal(400);
    expect(res.data).to.have.property('errors').that.is.an('array');
  });

  it('should return 400 for invalid query parameters (GET /statistics)', async () => {
    const res = await axios.get(`${API_URL}/statistics?type=temp&group_by=years`, getHeaders(ADMIN_KEY));
    expect(res.status).to.equal(400);
    expect(res.data).to.have.property('errors').that.is.an('array');
  });

  // --- 401 Unauthorized ---
  it('should return 401 for missing API key', async () => {
    const res = await axios.get(`${API_URL}/devices`, { validateStatus: () => true }); // Без getHeaders
    expect(res.status).to.equal(401);
    expect(res.data.message).to.equal('API-ключ не предоставлен.');
  });

  it('should return 401 for invalid API key', async () => {
    const res = await axios.get(`${API_URL}/devices`, getHeaders('invalid-api-key'));
    expect(res.status).to.equal(401);
    expect(res.data.message).to.equal('Недействительный API-ключ.');
  });

  // --- 403 Forbidden ---
  it('should return 403 when read_only key tries to POST', async () => {
    const deviceData = { type: 'sensor', name: 'Forbidden Sensor', location: 'Forbidden', module: 'test_sensor_basic', interface_type: 'USB' };
    const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(READ_ONLY_KEY));
    expect(res.status).to.equal(403);
    expect(res.data.message).to.satisfy((msg) => msg.includes('Недостаточно прав') || msg.includes('только для чтения'));
  });

  it('should return 403 when management key tries to manage keys', async () => {
    const res = await axios.get(`${API_URL}/keys`, getHeaders(MANAGEMENT_KEY));
    expect(res.status).to.equal(403);
    expect(res.data.message).to.equal('Недостаточно прав для данного действия.');
  });

  // --- 404 Not Found ---
  it('should return 404 for non-existent device ID', async () => {
    const nonExistentId = uuidv4();
    const res = await axios.get(`${API_URL}/devices/${nonExistentId}/status`, getHeaders(ADMIN_KEY));
    expect(res.status).to.equal(404);
    expect(res.data.message).to.equal('Устройство не найдено.');
  });

  it('should return 404 for non-existent schedule ID', async () => {
     expect(testDeviceId, "Test device ID is required").to.exist;
     const nonExistentId = uuidv4();
     const res = await axios.delete(`${API_URL}/devices/${testDeviceId}/schedules/${nonExistentId}`, getHeaders(ADMIN_KEY));
     expect(res.status).to.equal(404);
     expect(res.data.message).to.equal('Расписание не найдено.');
   });

  it('should return 404 for non-existent API endpoint', async () => {
    const res = await axios.get(`${API_URL}/non-existent-route`, getHeaders(ADMIN_KEY));
    expect(res.status).to.equal(404); // Express обычно сам отдает 404
  });

  // --- 409 Conflict (Пример для создания существующего ключа) ---
  it('should return 409 when creating an existing API key', async () => {
    const keyData = { key: ADMIN_KEY, role: 'admin', description: 'Attempt to recreate' };
    const res = await axios.post(`${API_URL}/keys`, keyData, getHeaders(ADMIN_KEY));
    expect(res.status).to.equal(409);
    expect(res.data.message).to.equal('Такой ключ уже существует.');
  });

});