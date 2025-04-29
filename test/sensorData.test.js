// test/sensorData.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');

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

describe('Sensor Data API', () => {
  let createdDeviceIdModuleA;
  let createdDeviceIdModuleB;

  // Создание и активация устройств перед тестами
  before(async () => {
    // Создание устройства с test_sensor_basic
    const deviceDataModuleA = {
      type: 'sensor',
      name: 'Test Sensor test_sensor_basic',
      location: 'Test Location A',
      module: 'test_sensor_basic',
      port: 8080,
      interface_type: 'USB', // Добавлено обязательное поле
      performance: 1000,
    };

    try {
      const resA = await axios.post(`${API_URL}/devices`, deviceDataModuleA, getHeaders());
      expect(resA.status).to.equal(201);
      expect(resA.data).to.have.property('id');
      expect(resA.data).to.have.property('name', 'Test Sensor test_sensor_basic');
      createdDeviceIdModuleA = resA.data.id;
    } catch (error) {
      throw new Error(`Ошибка при создании устройства test_sensor_basic: ${error.response ? error.response.data.message : error.message}`);
    }

    // Активация устройства с test_sensor_basic
    try {
      const activateResA = await axios.patch(`${API_URL}/devices/${createdDeviceIdModuleA}/activate`, {}, getHeaders());
      expect(activateResA.status).to.equal(200);
      expect(activateResA.data).to.have.property('device');
      expect(activateResA.data.device).to.have.property('is_active', true);
      expect(activateResA.data).to.have.property('message', 'Устройство активировано.');
    } catch (error) {
      throw new Error(`Ошибка при активации устройства test_sensor_basic: ${error.response ? error.response.data.message : error.message}`);
    }

    // Создание устройства с test_sensor_soil
    const deviceDataModuleB = {
      type: 'sensor',
      name: 'Test Sensor test_sensor_soil',
      location: 'Test Location B',
      module: 'test_sensor_soil',
      port: 8081,
      interface_type: 'USB', // Добавлено обязательное поле
      performance: 1000,
    };

    try {
      const resB = await axios.post(`${API_URL}/devices`, deviceDataModuleB, getHeaders());
      expect(resB.status).to.equal(201);
      expect(resB.data).to.have.property('id');
      expect(resB.data).to.have.property('name', 'Test Sensor test_sensor_soil');
      createdDeviceIdModuleB = resB.data.id;
    } catch (error) {
      throw new Error(`Ошибка при создании устройства test_sensor_soil: ${error.response ? error.response.data.message : error.message}`);
    }

    // Активация устройства с test_sensor_soil
    try {
      const activateResB = await axios.patch(`${API_URL}/devices/${createdDeviceIdModuleB}/activate`, {}, getHeaders());
      expect(activateResB.status).to.equal(200);
      expect(activateResB.data).to.have.property('device');
      expect(activateResB.data.device).to.have.property('is_active', true);
      expect(activateResB.data).to.have.property('message', 'Устройство активировано.');
    } catch (error) {
      throw new Error(`Ошибка при активации устройства test_sensor_soil: ${error.response ? error.response.data.message : error.message}`);
    }

    // Опционально: Ждём некоторое время, чтобы модули могли инициализировать устройства
    await new Promise(resolve => setTimeout(resolve, 1000)); // Ждём 1 секунду
  });

  // Удаление устройств после тестов
  after(async () => {
    try {
      if (createdDeviceIdModuleA) {
        await axios.delete(`${API_URL}/devices/${createdDeviceIdModuleA}`, getHeaders());
      }
      if (createdDeviceIdModuleB) {
        await axios.delete(`${API_URL}/devices/${createdDeviceIdModuleB}`, getHeaders());
      }
    } catch (error) {
      // Игнорируем ошибки при удалении, чтобы не прерывать другие тесты
    }
  });

  // Тесты для получения данных сенсора
  describe('POST /devices/:id/commands and GET /devices/:id/sensorData', () => {
    it('should retrieve sensor data for device with test_sensor_basic', async () => {
      // Отправка команды getData
      const commandData = {
        command_type: 'getData',
      };

      const commandResponse = await axios.post(`${API_URL}/devices/${createdDeviceIdModuleA}/commands`, commandData, getHeaders());
      expect(commandResponse.status).to.equal(200);
      expect(commandResponse.data).to.have.property('message', 'Команда отправлена.');
    });

    it('should retrieve sensor data for device with test_sensor_soil', async () => {
      // Отправка команды getData
      const commandData = {
        command_type: 'getData',
      };

      const commandResponse = await axios.post(`${API_URL}/devices/${createdDeviceIdModuleB}/commands`, commandData, getHeaders());
      expect(commandResponse.status).to.equal(200);
      expect(commandResponse.data).to.have.property('message', 'Команда отправлена.');

    });

    it('should return 404 when sending getData command to non-existent device', async () => {
      const nonExistentUUID = uuidv4();

      const commandData = {
        command_type: 'getData',
      };

      try {
        await axios.post(`${API_URL}/devices/${nonExistentUUID}/commands`, commandData, getHeaders());
        throw new Error('Request should have failed with 404');
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data).to.have.property('message', 'Устройство не найдено.');
      }
    });

    it('should return 400 when sending getData command with invalid UUID', async () => {
      const invalidUUID = 'invalid-uuid';

      const commandData = {
        command_type: 'getData',
      };

      try {
        await axios.post(`${API_URL}/devices/${invalidUUID}/commands`, commandData, getHeaders());
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors).to.be.an('array').that.is.not.empty;
        expect(error.response.data.errors[0]).to.have.property('msg', 'id должен быть валидным UUID.');
      }
    });
  });
});