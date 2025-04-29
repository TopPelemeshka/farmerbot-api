// test/commands.test.js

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

describe('Commands API', () => {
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
    createdDeviceId = res.data.id;
  });

  // Тест отправки команды устройству
  describe('POST /devices/:id/commands', () => {
    it('should send a valid command to the device', async () => {
      const commandData = {
        command_type: 'turnOn',
        parameters: {
          power: 80,
        },
      };

      const response = await axios.post(
        `${API_URL}/devices/${createdDeviceId}/commands`,
        commandData,
        getHeaders()
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('message', 'Команда отправлена.');
      expect(response.data).to.have.property('command');
      expect(response.data.command).to.have.property('command_type', 'turnOn');
      expect(response.data.command).to.have.property('parameters');
      expect(response.data.command.parameters).to.have.property('power', 80);
    });

    it('should return 400 for invalid command_type', async () => {
      const commandData = {
        command_type: 'invalidCommand',
        parameters: {},
      };

      try {
        await axios.post(
          `${API_URL}/devices/${createdDeviceId}/commands`,
          commandData,
          getHeaders()
        );
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('message');
        expect(error.response.data.message).to.match(/недопустима для устройства типа/);
      }
    });

    it('should return 400 for invalid UUID', async () => {
      const commandData = {
        command_type: 'turnOn',
        parameters: {
          power: 80,
        },
      };

      try {
        await axios.post(
          `${API_URL}/devices/non-existent-id/commands`,
          commandData,
          getHeaders()
        );
        // Если запрос не выбросит ошибку, тест не должен пройти
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors).to.be.an('array').that.is.not.empty;
        expect(error.response.data.errors[0]).to.have.property('msg', 'id должен быть валидным UUID.');
      }
    });

    it('should return 404 for non-existent device', async () => {
      const commandData = {
        command_type: 'turnOn',
        parameters: {
          power: 80,
        },
      };

      const nonExistentUUID = '123e4567-e89b-12d3-a456-426614174000'; // Пример валидного UUID

      try {
        await axios.post(
          `${API_URL}/devices/${nonExistentUUID}/commands`,
          commandData,
          getHeaders()
        );
        // Если запрос не выбросит ошибку, тест не должен пройти
        throw new Error('Request should have failed with 404');
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data).to.have.property('message', 'Устройство не найдено.');
      }
    });    

  });

  // Очистка после тестов
  after(async () => {
    await axios.delete(`${API_URL}/devices/${createdDeviceId}`, getHeaders());
  });
});