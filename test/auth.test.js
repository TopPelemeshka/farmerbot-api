// test/auth.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';

describe('Authentication', () => {
  // Вспомогательная функция для получения заголовков с API-ключом
  function getHeaders(apiKey = 'cucumber') {
    return {
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
      },
    };
  }

  // Тест без API-ключа
  it('should return 401 for requests without API key', async () => {
    try {
      await axios.get(`${API_URL}/devices`);
    } catch (error) {
      expect(error.response.status).to.equal(401);
      expect(error.response.data).to.have.property('message', 'API-ключ не предоставлен.');
    }
  });

  // Тест с неправильным API-ключом
  it('should return 401 for requests with invalid API key', async () => {
    try {
      await axios.get(`${API_URL}/devices`, getHeaders('invalid-key'));
    } catch (error) {
      expect(error.response.status).to.equal(401);
      expect(error.response.data).to.have.property('message', 'Недействительный API-ключ.');
    }
  });

  // Тест с правильным API-ключом
  it('should allow access with valid API key', async () => {
    // Создание устройства для проверки доступа
    const deviceData = {
      type: 'sensor',
      name: 'Auth Test Sensor',
      location: 'Auth Test Location',
      module: 'moduleA',
      port: 6789,
      performance: 2500,
    };

    const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
    expect(res.status).to.equal(201);
    expect(res.data).to.have.property('id');

    const deviceId = res.data.id;

    // Попытка получить устройства с правильным API-ключом
    const getResponse = await axios.get(`${API_URL}/devices`, getHeaders());
    expect(getResponse.status).to.equal(200);
    expect(getResponse.data).to.be.an('array');
    const device = getResponse.data.find((d) => d.id === deviceId);
    expect(device).to.exist;

    // Очистка
    await axios.delete(`${API_URL}/devices/${deviceId}`, getHeaders());
  });
});
