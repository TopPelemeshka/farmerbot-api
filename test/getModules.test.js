// test/getModules.test.js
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
    console.warn('WARN [getModules.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[getModules.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}..., Management: ${keys.management.substring(0, 4)}..., ReadOnly: ${keys.read_only.substring(0, 4)}...`);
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

describe('GET /devices/modules', () => {
  it('should return modules for admin', async () => {
    const res = await axios.get(`${API_URL}/devices/modules`, getHeaders(ADMIN_KEY)); // Используем переменную
    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('object');

    // Проверим, что есть типы устройств
    expect(res.data).to.have.property('sensor').that.is.an('array');
    expect(res.data).to.have.property('lamp').that.is.an('array');
    expect(res.data).to.have.property('camera').that.is.an('array');
    expect(res.data).to.have.property('irrigation').that.is.an('array');
    expect(res.data).to.have.property('ventilation').that.is.an('array');
    expect(res.data).to.have.property('manipulator').that.is.an('array');
    expect(res.data).to.have.property('other').that.is.an('array');
  });

  it('should return modules for read_only', async () => {
    const res = await axios.get(`${API_URL}/devices/modules`, getHeaders(READ_ONLY_KEY)); // Используем переменную
    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('object');
  });

  it('should return modules for management', async () => {
    const res = await axios.get(`${API_URL}/devices/modules`, getHeaders(MANAGEMENT_KEY)); // Используем переменную
    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('object');
  });
});