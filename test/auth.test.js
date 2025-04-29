// test/auth.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';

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
  it('should allow access with a valid admin API key (cucumber)', async () => {
    const res = await axios.get(`${API_URL}/devices`, getHeaders('cucumber'));
    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('array');
  });

  // Проверка read_only ключа (pumpkin)
  it('should identify read_only key (pumpkin) and allow only GET requests', async () => {
    try {
      // Проверяем keyinfo
      const keyInfoRes = await axios.get(`${API_URL}/keyinfo`, getHeaders('pumpkin'));
      expect(keyInfoRes.status).to.equal(200);
      expect(keyInfoRes.data).to.have.property('role', 'read_only');

      // Пробуем сделать POST (создать устройство)
      const deviceData = {
        type: 'sensor',
        name: 'Test Sensor read_only key',
        location: 'Test',
        module: 'moduleA',
        port: 9999,
        interface_type: 'USB', // Добавлено обязательное поле
        performance: 1000,
      };

      await axios.post(`${API_URL}/devices`, deviceData, getHeaders('pumpkin'));
      throw new Error('Request should have failed with 403');
    } catch (error) {
      if (error.response) {
        // Сервер ответил с ошибкой
        console.log('Ответ сервера:', error.response.status, error.response.data);
        expect(error.response.status).to.equal(403);
        expect(error.response.data).to.have.property('message');
      } else {
        // Произошла другая ошибка (например, сеть)
        console.log('Ошибка запроса:', error.message);
        throw error; // Проброс ошибки для завершения теста как неуспешного
      }
    }
  });

  // Проверка management ключа (sunflower)
  it('should identify management key (sunflower) which can do all except managing keys', async () => {
    try {
      // Проверяем keyinfo
      const keyInfoRes = await axios.get(`${API_URL}/keyinfo`, getHeaders('sunflower'));
      expect(keyInfoRes.status).to.equal(200);
      expect(keyInfoRes.data).to.have.property('role', 'management');

      // Пробуем создать устройство - должно пройти
      const deviceData = {
        type: 'sensor',
        name: 'Test Sensor management key',
        location: 'Test',
        module: 'test_sensor_basic',
        port: 9998,
        interface_type: 'USB', // Добавлено обязательное поле
        performance: 1000,
      };

      const createDeviceRes = await axios.post(`${API_URL}/devices`, deviceData, getHeaders('sunflower'));
      expect(createDeviceRes.status).to.equal(201);
      const deviceId = createDeviceRes.data.id;

      // Удаляем устройство для очистки
      await axios.delete(`${API_URL}/devices/${deviceId}`, getHeaders('sunflower'));

      // Пробуем управлять ключами (что разрешено только admin)
      // Например, получить список ключей
      try {
        await axios.get(`${API_URL}/keys`, getHeaders('sunflower'));
        throw new Error('Request should have failed with 403');
      } catch (error) {
        if (error.response) {
          console.log('Ответ сервера при попытке получить ключи с management ключом:', error.response.status, error.response.data);
          expect(error.response.status).to.equal(403);
        } else {
          console.log('Ошибка запроса при попытке получить ключи с management ключом:', error.message);
          throw error;
        }
      }
    } catch (error) {
      console.log('Ошибка в тесте management ключа:', error.message);
      throw error;
    }
  });

  // Проверка admin ключа (cucumber) на просмотр ролей
  it('should return correct info for admin key', async () => {
    const keyInfoRes = await axios.get(`${API_URL}/keyinfo`, getHeaders('cucumber'));
    expect(keyInfoRes.status).to.equal(200);
    expect(keyInfoRes.data).to.have.property('role', 'admin');
  });
});