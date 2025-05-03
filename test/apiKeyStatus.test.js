// test/apiKeyStatus.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [apiKeyStatus.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[apiKeyStatus.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

// Функция для получения заголовков с API-ключом
function getHeaders(apiKey) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    // Не пробрасываем ошибки axios по умолчанию для проверки статусов
    validateStatus: () => true
  };
}

describe('API Key Enable/Disable Functionality', () => {
  let testApiKey = null;
  const testKeyBase = `test-status-key-${Date.now()}`;

  // Создание временного ключа перед тестами
  before(async function() {
    this.timeout(10000);
    testApiKey = testKeyBase;
    const keyData = {
      key: testApiKey,
      description: 'Key for enable/disable testing',
      role: 'management', // Дадим ему роль management
      is_enabled: true // Создаем включенным
    };
    try {
      const res = await axios.post(`${API_URL}/keys`, keyData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      console.log(`[API Key Status Setup] Создан тестовый ключ: ${testApiKey}`);
    } catch (error) {
        // Если ключ уже существует (например, от предыдущего неудачного запуска теста)
        if (error.response && error.response.status === 409) {
            console.warn(`[API Key Status Setup] Тестовый ключ ${testApiKey} уже существует. Попытка включить его.`);
            try {
                await axios.patch(`${API_URL}/keys/${testApiKey}/enable`, {}, getHeaders(ADMIN_KEY));
            } catch (enableError) {
                 console.error(`[API Key Status Setup] Не удалось включить существующий ключ ${testApiKey}:`, enableError.response?.data || enableError.message);
                 throw new Error(`Не удалось подготовить тестовый ключ: ${enableError.message}`);
            }
        } else {
            console.error("[API Key Status Setup] Ошибка создания ключа:", error.response?.data || error.message);
            throw new Error(`Не удалось создать тестовый ключ: ${error.message}`);
        }
    }
  });

  // Удаление временного ключа после тестов
  after(async function() {
    this.timeout(10000);
    if (testApiKey) {
      try {
        await axios.delete(`${API_URL}/keys/${testApiKey}`, getHeaders(ADMIN_KEY));
        console.log(`[API Key Status Cleanup] Удален тестовый ключ: ${testApiKey}`);
      } catch (error) {
        if (!error.response || error.response.status !== 404) {
           console.warn(`[API Key Status Cleanup] Ошибка удаления ключа ${testApiKey}:`, error.response?.data || error.message);
        }
      }
    }
  });

  it('should initially allow access with the new key', async () => {
    const res = await axios.get(`${API_URL}/keyinfo`, getHeaders(testApiKey));
    expect(res.status).to.equal(200);
    expect(res.data.key).to.equal(testApiKey);
    expect(res.data.role).to.equal('management');
  });

  it('should disable the API key using admin key', async () => {
    const res = await axios.patch(`${API_URL}/keys/${testApiKey}/disable`, {}, getHeaders(ADMIN_KEY));
    expect(res.status).to.equal(200);
    expect(res.data.message).to.equal('Ключ отключен.');
    expect(res.data.apiKey.key).to.equal(testApiKey);
    expect(res.data.apiKey.is_enabled).to.be.false;

    // Проверяем, что статус действительно изменился в базе (через GET /keys)
    const listRes = await axios.get(`${API_URL}/keys`, getHeaders(ADMIN_KEY));
    const updatedKeyInfo = listRes.data.find(k => k.key === testApiKey);
    expect(updatedKeyInfo).to.exist;
    expect(updatedKeyInfo.is_enabled).to.be.false;
  });

  it('should deny access with the disabled key', async () => {
    const res = await axios.get(`${API_URL}/keyinfo`, getHeaders(testApiKey));
    expect(res.status).to.equal(403);
    expect(res.data.message).to.equal('API-ключ отключен.');

    // Попробуем другой эндпоинт
    const devicesRes = await axios.get(`${API_URL}/devices`, getHeaders(testApiKey));
    expect(devicesRes.status).to.equal(403);
    expect(devicesRes.data.message).to.equal('API-ключ отключен.');
  });

  it('should enable the API key using admin key', async () => {
    const res = await axios.patch(`${API_URL}/keys/${testApiKey}/enable`, {}, getHeaders(ADMIN_KEY));
    expect(res.status).to.equal(200);
    expect(res.data.message).to.equal('Ключ включен.');
    expect(res.data.apiKey.key).to.equal(testApiKey);
    expect(res.data.apiKey.is_enabled).to.be.true;

     // Проверяем, что статус действительно изменился в базе (через GET /keys)
     const listRes = await axios.get(`${API_URL}/keys`, getHeaders(ADMIN_KEY));
     const updatedKeyInfo = listRes.data.find(k => k.key === testApiKey);
     expect(updatedKeyInfo).to.exist;
     expect(updatedKeyInfo.is_enabled).to.be.true;
  });

  it('should allow access again with the re-enabled key', async () => {
    const res = await axios.get(`${API_URL}/keyinfo`, getHeaders(testApiKey));
    expect(res.status).to.equal(200);
    expect(res.data.key).to.equal(testApiKey);
  });

  it('should return 404 when trying to disable a non-existent key', async () => {
     const nonExistentKey = `non-existent-${Date.now()}`;
     const res = await axios.patch(`${API_URL}/keys/${nonExistentKey}/disable`, {}, getHeaders(ADMIN_KEY));
     expect(res.status).to.equal(404);
     expect(res.data.message).to.equal('Ключ не найден.');
  });

   it('should return 404 when trying to enable a non-existent key', async () => {
     const nonExistentKey = `non-existent-${Date.now()}`;
     const res = await axios.patch(`${API_URL}/keys/${nonExistentKey}/enable`, {}, getHeaders(ADMIN_KEY));
     expect(res.status).to.equal(404);
     expect(res.data.message).to.equal('Ключ не найден.');
   });

});