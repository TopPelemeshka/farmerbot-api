// test/getDevices.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api'; // Замените на ваш актуальный URL
const API_KEY = 'cucumber'; // Замените на ваш актуальный API-ключ

// Вспомогательная функция для получения заголовков
function getHeaders() {
  return {
    headers: {
      'x-api-key': API_KEY,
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
      name: 'Test Sensor',
      location: 'Test Location',
      module: 'test_sensor_basic',
      port: 5678,
      interface_type: 'USB', // Добавлено обязательное поле
      performance: 2000,
    };

    const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
    expect(res.status).to.equal(201);
    expect(res.data).to.have.property('id');
    testDeviceId = res.data.id;
  });

  it('should retrieve all devices', async () => {
    const response = await axios.get(`${API_URL}/devices`, getHeaders());

    expect(response.status).to.equal(200);
    expect(response.data).to.be.an('array');
    expect(response.data.length).to.be.at.least(1);

    // Проверяем, что созданное устройство присутствует в списке
    const device = response.data.find((d) => d.id === testDeviceId);
    expect(device).to.exist;
    expect(device).to.have.property('name', 'Test Sensor');
  });

  // Очистка после тестов
  after(async () => {
    await axios.delete(`${API_URL}/devices/${testDeviceId}`, getHeaders());
  });
});