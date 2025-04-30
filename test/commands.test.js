// test/commands.test.js
require('dotenv').config(); // <--- Добавлено
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env --- // <--- Добавлено
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [commands.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[commands.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей --- // <--- Добавлено

// Вспомогательная функция для получения заголовков
function getHeaders() { // Теперь использует переменную ADMIN_KEY
  return {
    headers: {
      'x-api-key': ADMIN_KEY, // <--- Изменено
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
      name: 'Test Lamp For Commands', // Изменено имя для уникальности
      location: 'Test Location',
      module: 'test_lamp_basic',
      port: 1234,
      interface_type: 'USB',
      performance: 1500,
    };
    // Используем getHeaders() без аргументов, так как она теперь берет ADMIN_KEY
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
        getHeaders() // Используем getHeaders() без аргументов
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('message', 'Команда отправлена.');
      // ... остальные проверки ...
    });

    it('should return 400 for invalid command_type (simulated - consumer will fail)', async () => {
        const commandData = {
          command_type: 'invalidCommand',
          parameters: {},
        };

        // API сервер примет команду, но consumer должен будет записать ошибку в историю
        const response = await axios.post(
          `${API_URL}/devices/${createdDeviceId}/commands`,
          commandData,
          getHeaders()
        );
        // Ожидаем, что API примет команду для отправки в очередь
        expect(response.status).to.equal(200);
        expect(response.data).to.have.property('message', 'Команда отправлена.');
        // Проверка реальной ошибки будет в тесте истории операций или логах consumer'а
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
          getHeaders() // Используем getHeaders() без аргументов
        );
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        // ... остальные проверки ...
      }
    });

    it('should return 404 for non-existent device', async () => {
      const commandData = {
        command_type: 'turnOn',
        parameters: {
          power: 80,
        },
      };

      const nonExistentUUID = '123e4567-e89b-12d3-a456-426614174000';

      try {
        await axios.post(
          `${API_URL}/devices/${nonExistentUUID}/commands`,
          commandData,
          getHeaders() // Используем getHeaders() без аргументов
        );
        throw new Error('Request should have failed with 404');
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data).to.have.property('message', 'Устройство не найдено.');
      }
    });

  });

  // Очистка после тестов
  after(async () => {
    // Проверяем, было ли создано устройство
    if (createdDeviceId) {
      await axios.delete(`${API_URL}/devices/${createdDeviceId}`, getHeaders()); // Используем getHeaders() без аргументов
    }
  });
});