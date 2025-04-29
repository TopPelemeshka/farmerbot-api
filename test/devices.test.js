// test/devices.test.js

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

describe('Devices API', () => {
  let createdDeviceId;

  // Создание устройства перед тестами
  before(async () => {
    const deviceData = {
      type: 'lamp',
      name: 'Test Lamp',
      location: 'Test Location',
      module: 'test_lamp_basic',
      port: 1234,
      interface_type: 'USB', // Добавлено обязательное поле
      performance: 1500,
    };

    const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
    expect(res.status).to.equal(201);
    expect(res.data).to.have.property('id');
    expect(res.data.name).to.equal('Test Lamp');

    createdDeviceId = res.data.id;
  });

  // Тест активации устройства
  describe('PATCH /devices/{id}/activate', () => {
    it('should activate the device', async () => {
      const response = await axios.patch(
        `${API_URL}/devices/${createdDeviceId}/activate`,
        {},
        getHeaders()
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('device');
      expect(response.data.device).to.have.property('is_active', true);
      expect(response.data).to.have.property('message', 'Устройство активировано.');
    });
  });

  // Тест деактивации устройства
  describe('PATCH /devices/{id}/deactivate', () => {
    it('should deactivate the device', async () => {
      const response = await axios.patch(
        `${API_URL}/devices/${createdDeviceId}/deactivate`,
        {},
        getHeaders()
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('device');
      expect(response.data.device).to.have.property('is_active', false);
      expect(response.data).to.have.property('message', 'Устройство деактивировано.');
    });
  });

  // Очистка после тестов
  after(async () => {
    await axios.delete(`${API_URL}/devices/${createdDeviceId}`, getHeaders());
  });
});