// test/devices.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';
const API_KEY = 'cucumber'; // Замените на ваш тестовый API-ключ

// Helper function to get headers with API key
const getHeaders = () => ({
  headers: {
    'x-api-key': API_KEY,
    'Content-Type': 'application/json'
  }
});

describe('Devices API', () => {
  let createdDeviceId;

  // Test GET /api/devices
  describe('GET /devices', () => {
    it('should retrieve all devices', async () => {
      const response = await axios.get(`${API_URL}/devices`, getHeaders());
      expect(response.status).to.equal(200);
      expect(response.data).to.be.an('array');
    });
  });

  // Test POST /api/devices
  describe('POST /devices', () => {
    it('should create a new device', async () => {
      const newDevice = {
        "type": "lamp",
        "name": "Test Lamp",
        "location": "Test Location",
        "module": "moduleA",
        "port": 1234,
        "performance": 1500
      };

      const response = await axios.post(`${API_URL}/devices`, newDevice, getHeaders());
      expect(response.status).to.equal(201);
      expect(response.data).to.include(newDevice);
      expect(response.data).to.have.property('id');
      createdDeviceId = response.data.id; // Сохраняем ID для последующих тестов
    });

    it('should return 400 for invalid data', async () => {
      const invalidDevice = {
        // Отсутствуют обязательные поля
        name: 'Invalid Device'
      };

      try {
        await axios.post(`${API_URL}/devices`, invalidDevice, getHeaders());
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('message');
      }
    });
  });

  // Test PATCH /api/devices/{id}/activate
  describe('PATCH /devices/{id}/activate', () => {
    it('should activate the device', async () => {
      const response = await axios.patch(`${API_URL}/devices/${createdDeviceId}/activate`, {}, getHeaders());
      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('is_active', true);
    });

    it('should return 404 for non-existing device', async () => {
      try {
        await axios.patch(`${API_URL}/devices/nonexistentid/activate`, {}, getHeaders());
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data).to.have.property('message');
      }
    });
  });

  // Test PATCH /api/devices/{id}/deactivate
  describe('PATCH /devices/{id}/deactivate', () => {
    it('should deactivate the device', async () => {
      const response = await axios.patch(`${API_URL}/devices/${createdDeviceId}/deactivate`, {}, getHeaders());
      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('is_active', false);
    });

    it('should return 404 for non-existing device', async () => {
      try {
        await axios.patch(`${API_URL}/devices/nonexistentid/deactivate`, {}, getHeaders());
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data).to.have.property('message');
      }
    });
  });

  // Cleanup: Delete the created device after tests
  after(async () => {
    if (createdDeviceId) {
      try {
        await axios.delete(`${API_URL}/devices/${createdDeviceId}`, getHeaders());
      } catch (error) {
        console.error(`Failed to delete device with ID ${createdDeviceId}:`, error.message);
      }
    }
  });
});
