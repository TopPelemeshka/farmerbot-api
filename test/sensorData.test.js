// test/sensorData.test.js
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
    console.warn('WARN [sensorData.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[sensorData.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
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

describe('Sensor Data API', () => {
  let createdDeviceIdModuleA;
  let createdDeviceIdModuleB;

  // Создание и активация устройств перед тестами
  before(async function() { // Добавляем async и this.timeout
      this.timeout(20000); // Увеличиваем таймаут для before
    // Создание устройства с test_sensor_basic
    const deviceDataModuleA = {
      type: 'sensor',
      name: 'Test Sensor Basic Data', // Уникальное имя
      location: 'Test Location A',
      module: 'test_sensor_basic',
      port: 8080,
      interface_type: 'USB',
      // performance не нужен
    };

    try {
      const resA = await axios.post(`${API_URL}/devices`, deviceDataModuleA, getHeaders()); // Используем getHeaders()
      expect(resA.status).to.equal(201);
      createdDeviceIdModuleA = resA.data.id;
    } catch (error) {
      throw new Error(`Ошибка при создании устройства test_sensor_basic: ${error.response ? error.response.data.message : error.message}`);
    }

    // Активация устройства с test_sensor_basic
    try {
      const activateResA = await axios.patch(`${API_URL}/devices/${createdDeviceIdModuleA}/activate`, {}, getHeaders()); // Используем getHeaders()
      expect(activateResA.status).to.equal(200);
    } catch (error) {
      throw new Error(`Ошибка при активации устройства test_sensor_basic: ${error.response ? error.response.data.message : error.message}`);
    }

    // Создание устройства с test_sensor_soil
    const deviceDataModuleB = {
      type: 'sensor',
      name: 'Test Sensor Soil Data', // Уникальное имя
      location: 'Test Location B',
      module: 'test_sensor_soil',
      port: 8081,
      interface_type: 'USB',
      // performance не нужен
    };

    try {
      const resB = await axios.post(`${API_URL}/devices`, deviceDataModuleB, getHeaders()); // Используем getHeaders()
      expect(resB.status).to.equal(201);
      createdDeviceIdModuleB = resB.data.id;
    } catch (error) {
      throw new Error(`Ошибка при создании устройства test_sensor_soil: ${error.response ? error.response.data.message : error.message}`);
    }

    // Активация устройства с test_sensor_soil
    try {
      const activateResB = await axios.patch(`${API_URL}/devices/${createdDeviceIdModuleB}/activate`, {}, getHeaders()); // Используем getHeaders()
      expect(activateResB.status).to.equal(200);
    } catch (error) {
      throw new Error(`Ошибка при активации устройства test_sensor_soil: ${error.response ? error.response.data.message : error.message}`);
    }

    await new Promise(resolve => setTimeout(resolve, 1000)); // Ждём 1 секунду
  });

  // Удаление устройств после тестов
  after(async () => {
    try {
      if (createdDeviceIdModuleA) {
        await axios.delete(`${API_URL}/devices/${createdDeviceIdModuleA}`, getHeaders()); // Используем getHeaders()
      }
      if (createdDeviceIdModuleB) {
        await axios.delete(`${API_URL}/devices/${createdDeviceIdModuleB}`, getHeaders()); // Используем getHeaders()
      }
    } catch (error) {
      // Игнорируем ошибки
    }
  });

  // Тесты для получения данных сенсора
  describe('POST /devices/:id/commands (getData)', () => { // Переименовали describe для ясности
    it('should send getData command for device with test_sensor_basic', async function() { // Добавили async
      this.timeout(10000); // Таймаут для этого теста
      const commandData = { command_type: 'getData' };
      const commandResponse = await axios.post(`${API_URL}/devices/${createdDeviceIdModuleA}/commands`, commandData, getHeaders()); // Используем getHeaders()
      expect(commandResponse.status).to.equal(200);
      expect(commandResponse.data).to.have.property('message', 'Команда отправлена.');
      // Дальнейшая проверка результата будет в тесте истории или статуса
    });

    it('should send getData command for device with test_sensor_soil', async function() { // Добавили async
        this.timeout(10000); // Таймаут для этого теста
        const commandData = { command_type: 'getData' };
        const commandResponse = await axios.post(`${API_URL}/devices/${createdDeviceIdModuleB}/commands`, commandData, getHeaders()); // Используем getHeaders()
        expect(commandResponse.status).to.equal(200);
        expect(commandResponse.data).to.have.property('message', 'Команда отправлена.');
        // Дальнейшая проверка результата будет в тесте истории или статуса
    });

    it('should return 404 when sending getData command to non-existent device', async () => {
      const nonExistentUUID = uuidv4();
      const commandData = { command_type: 'getData' };
      try {
        await axios.post(`${API_URL}/devices/${nonExistentUUID}/commands`, commandData, getHeaders()); // Используем getHeaders()
        throw new Error('Request should have failed with 404');
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data).to.have.property('message', 'Устройство не найдено.');
      }
    });

    it('should return 400 when sending getData command with invalid UUID', async () => {
      const invalidUUID = 'invalid-uuid';
      const commandData = { command_type: 'getData' };
      try {
        await axios.post(`${API_URL}/devices/${invalidUUID}/commands`, commandData, getHeaders()); // Используем getHeaders()
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors[0]).to.have.property('msg', 'id должен быть валидным UUID.');
      }
    });
  });
});