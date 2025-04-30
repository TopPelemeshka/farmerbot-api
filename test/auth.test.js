// test/auth.test.js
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
    console.warn('WARN [auth.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[auth.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}..., Management: ${keys.management.substring(0, 4)}..., ReadOnly: ${keys.read_only.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

describe('Authentication and Authorization', () => {
  function getHeaders(apiKey) {
    return {
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
      },
    };
  }

  // Проверка без API ключа
  it('should return 401 for requests without API key', async () => {
    try {
      await axios.get(`${API_URL}/devices`);
    } catch (error) {
      expect(error.response.status).to.equal(401);
      expect(error.response.data).to.have.property('message', 'API-ключ не предоставлен.');
    }
  });

  // Проверка с неправильным API ключом
  it('should return 401 for requests with invalid API key', async () => {
    try {
      await axios.get(`${API_URL}/devices`, getHeaders('invalid-key'));
    } catch (error) {
      expect(error.response.status).to.equal(401);
      expect(error.response.data).to.have.property('message', 'Недействительный API-ключ.');
    }
  });

  // Проверка c правильным API ключом (admin)
  it('should allow access with a valid admin API key', async () => { // Убрали имя ключа из описания
    const res = await axios.get(`${API_URL}/devices`, getHeaders(ADMIN_KEY)); // Используем переменную
    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('array');
  });

  // Проверка read_only ключа
  it('should identify read_only key and allow only GET requests', async () => { // Убрали имя ключа из описания
    let deviceIdToDelete = null; // Для очистки, если POST пройдет
    try {
      // Проверяем keyinfo
      const keyInfoRes = await axios.get(`${API_URL}/keyinfo`, getHeaders(READ_ONLY_KEY)); // Используем переменную
      expect(keyInfoRes.status).to.equal(200);
      expect(keyInfoRes.data).to.have.property('role', 'read_only');

      // Пробуем сделать POST (создать устройство)
      const deviceData = {
        type: 'sensor',
        name: 'Test Sensor read_only key',
        location: 'Test',
        module: 'test_sensor_basic', // Используем существующий модуль
        port: 9999,
        interface_type: 'USB',
        // performance: 1000, // Не требуется для sensor
      };

      await axios.post(`${API_URL}/devices`, deviceData, getHeaders(READ_ONLY_KEY)); // Используем переменную
      // Если POST прошел, сохраняем ID для удаления
      // deviceIdToDelete = res.data.id; // Это не должно выполниться
      throw new Error('Request should have failed with 403');
    } catch (error) {
      if (error.response) {
        // Сервер ответил с ошибкой
        console.log('Ответ сервера (read_only POST):', error.response.status, error.response.data);
        expect(error.response.status).to.equal(403);
        // Сообщение может быть разным в зависимости от middleware (authorize или authenticate)
        expect(error.response.data).to.have.property('message');
        // Можно проверить оба варианта сообщения
        expect(error.response.data.message).to.satisfy((msg) => {
            return msg === 'Ваш ключ только для чтения. Нельзя выполнять данный запрос.' || msg === 'Недостаточно прав для данного действия.';
        });
      } else {
        // Произошла другая ошибка (например, сеть)
        console.log('Ошибка запроса (read_only POST):', error.message);
        throw error; // Проброс ошибки для завершения теста как неуспешного
      }
    } finally {
       // Очистка, если вдруг POST прошел (маловероятно)
       if (deviceIdToDelete) {
           await axios.delete(`${API_URL}/devices/${deviceIdToDelete}`, getHeaders(ADMIN_KEY));
           console.log(`[Cleanup auth.test.js] Удалено устройство, созданное read_only ключом: ${deviceIdToDelete}`);
       }
    }
  });

  // Проверка management ключа
  it('should identify management key which can do all except managing keys', async () => { // Убрали имя ключа из описания
    let deviceId = null; // Для очистки
    try {
      // Проверяем keyinfo
      const keyInfoRes = await axios.get(`${API_URL}/keyinfo`, getHeaders(MANAGEMENT_KEY)); // Используем переменную
      expect(keyInfoRes.status).to.equal(200);
      expect(keyInfoRes.data).to.have.property('role', 'management');

      // Пробуем создать устройство - должно пройти
      const deviceData = {
        type: 'sensor',
        name: 'Test Sensor management key',
        location: 'Test',
        module: 'test_sensor_basic',
        port: 9998,
        interface_type: 'USB',
        // performance: 1000, // Не требуется для sensor
      };

      const createDeviceRes = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(MANAGEMENT_KEY)); // Используем переменную
      expect(createDeviceRes.status).to.equal(201);
      deviceId = createDeviceRes.data.id; // Сохраняем для удаления

      // Удаляем устройство для очистки (с тем же management ключом)
      await axios.delete(`${API_URL}/devices/${deviceId}`, getHeaders(MANAGEMENT_KEY)); // Используем переменную
      deviceId = null; // Сбрасываем ID после успешного удаления

      // Пробуем управлять ключами (что разрешено только admin)
      // Например, получить список ключей
      try {
        await axios.get(`${API_URL}/keys`, getHeaders(MANAGEMENT_KEY)); // Используем переменную
        throw new Error('Request should have failed with 403');
      } catch (keysError) {
        if (keysError.response) {
          console.log('Ответ сервера при попытке получить ключи с management ключом:', keysError.response.status, keysError.response.data);
          expect(keysError.response.status).to.equal(403);
          expect(keysError.response.data).to.have.property('message', 'Недостаточно прав для данного действия.');
        } else {
          console.log('Ошибка запроса при попытке получить ключи с management ключом:', keysError.message);
          throw keysError;
        }
      }
    } catch (error) {
      console.log('Ошибка в тесте management ключа:', error.message);
      // Очистка, если устройство не было удалено
       if (deviceId) {
            await axios.delete(`${API_URL}/devices/${deviceId}`, getHeaders(ADMIN_KEY)); // Используем админский ключ для надежности
            console.log(`[Cleanup auth.test.js] Удалено устройство, созданное management ключом: ${deviceId}`);
       }
      throw error;
    }
  });

  // Проверка admin ключа на просмотр ролей
  it('should return correct info for admin key', async () => {
    const keyInfoRes = await axios.get(`${API_URL}/keyinfo`, getHeaders(ADMIN_KEY)); // Используем переменную
    expect(keyInfoRes.status).to.equal(200);
    expect(keyInfoRes.data).to.have.property('role', 'admin');
  });
});