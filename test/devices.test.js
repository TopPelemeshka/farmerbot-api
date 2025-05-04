// test/devices.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid'); // Добавим для генерации ID

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [devices.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[devices.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}..., Management: ${keys.management.substring(0,4)}..., ReadOnly: ${keys.read_only.substring(0,4)}...`);
  return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

// Вспомогательная функция для получения заголовков
function getHeaders(apiKey = ADMIN_KEY) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
     // Важно для тестов: не пробрасывать ошибки автоматически
     validateStatus: () => true
  };
}

// --- Тесты активации/деактивации (оставляем как есть) ---
describe('Devices API - Activation/Deactivation', () => {
  let createdDeviceId;

  before(async function() { // Добавим function для this.timeout
    this.timeout(10000); // Таймаут для before
    const deviceData = {
      type: 'lamp',
      name: `Test Lamp Activation ${Date.now()}`, // Уникальное имя
      location: 'Test Location Activation',
      module: 'test_lamp_basic',
      port: 1234,
      interface_type: 'USB',
      performance: 1500,
    };
    try {
       const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
       expect(res.status).to.equal(201);
       expect(res.data).to.have.property('id');
       createdDeviceId = res.data.id;
    } catch (error) {
       console.error("Ошибка создания устройства в before hook:", error.response?.data || error.message);
       throw error; // Прерываем выполнение
    }
  });

  describe('PATCH /devices/{id}/activate', () => {
    it('should activate the device', async () => {
      const response = await axios.patch(
        `${API_URL}/devices/${createdDeviceId}/activate`,
        {},
        getHeaders()
      );
      expect(response.status).to.equal(200);
      expect(response.data?.device?.is_active).to.be.true;
    });
  });

  describe('PATCH /devices/{id}/deactivate', () => {
    it('should deactivate the device', async () => {
      await axios.patch(`${API_URL}/devices/${createdDeviceId}/activate`, {}, getHeaders()); // Activate first
      const response = await axios.patch(
        `${API_URL}/devices/${createdDeviceId}/deactivate`,
        {},
        getHeaders()
      );
      expect(response.status).to.equal(200);
      expect(response.data?.device?.is_active).to.be.false;
    });
  });

  after(async function() { // Добавим function для this.timeout
    this.timeout(10000); // Таймаут для after
    if (createdDeviceId) {
       try {
         await axios.delete(`${API_URL}/devices/${createdDeviceId}`, getHeaders());
       } catch (e) {
          if (e.response?.status !== 404) {
             console.warn(`[Cleanup Activation Tests] Ошибка удаления устройства ${createdDeviceId}: ${e.message}`);
          }
       }
    }
  });
});

// --- НОВЫЕ ТЕСТЫ ДЛЯ ОБНОВЛЕНИЯ ---
describe('Devices API - Update (PATCH /devices/:id)', () => {
    let deviceToUpdateId = null;
    const initialName = `Device To Update ${Date.now()}`;
    const initialLocation = 'Initial Location';
    const initialInterfaceConfig = { com_port: "COM98", baud_rate: 9600 };
    const initialPerformance = 500;

    before(async function() {
        this.timeout(15000);
        const deviceData = {
            type: 'irrigation', // Тип, требующий performance
            name: initialName,
            location: initialLocation,
            module: 'test_irrigation_basic', // Модуль для irrigation
            interface_type: 'COM',
            interface_config: initialInterfaceConfig,
            performance: initialPerformance,
        };
        try {
            const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
            expect(res.status, `Ошибка создания тестового устройства: ${res.data?.message}`).to.equal(201);
            deviceToUpdateId = res.data.id;
            console.log(`[Update Test Setup] Создано устройство для обновления: ${deviceToUpdateId}`);
        } catch (error) {
            console.error("Ошибка создания устройства в before hook:", error.response?.data || error.message);
            throw error;
        }
    });

    after(async function() {
        this.timeout(10000);
        if (deviceToUpdateId) {
            try {
                await axios.delete(`${API_URL}/devices/${deviceToUpdateId}`, getHeaders(ADMIN_KEY));
                console.log(`[Update Test Cleanup] Удалено устройство: ${deviceToUpdateId}`);
            } catch (e) {
                 if (e.response?.status !== 404) {
                    console.warn(`[Update Test Cleanup] Ошибка удаления устройства ${deviceToUpdateId}: ${e.message}`);
                 }
            }
        }
    });

    it('should partially update device name and location with admin key', async () => {
        const updates = {
            name: "Updated Device Name",
            location: "Updated Location"
        };
        const res = await axios.patch(`${API_URL}/devices/${deviceToUpdateId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.id).to.equal(deviceToUpdateId);
        expect(res.data.name).to.equal(updates.name);
        expect(res.data.location).to.equal(updates.location);
        // Проверяем, что остальные поля не изменились
        expect(res.data.performance).to.equal(initialPerformance);
        expect(res.data.interface_config).to.deep.equal(initialInterfaceConfig);
    });

    it('should partially update interface_config with management key', async () => {
        const updates = {
            interface_config: { com_port: "COM99", baud_rate: 19200 } // Обновляем конфиг
        };
        const res = await axios.patch(`${API_URL}/devices/${deviceToUpdateId}`, updates, getHeaders(MANAGEMENT_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.interface_config).to.deep.equal(updates.interface_config);
        // Проверяем, что имя осталось от предыдущего теста
        expect(res.data.name).to.equal("Updated Device Name");
    });

     it('should partially update performance with admin key', async () => {
        const updates = {
            performance: 750.5
        };
        const res = await axios.patch(`${API_URL}/devices/${deviceToUpdateId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.performance).to.equal(updates.performance);
    });

    it('should return 403 when updating with read_only key', async () => {
        const updates = { location: "Forbidden Update" };
        const res = await axios.patch(`${API_URL}/devices/${deviceToUpdateId}`, updates, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(403);
        expect(res.data.message).to.satisfy((msg) => msg.includes('Недостаточно прав') || msg.includes('только для чтения'));
    });

    it('should return 400 when trying to update forbidden fields (type)', async () => {
        const updates = { type: 'lamp' };
        const res = await axios.patch(`${API_URL}/devices/${deviceToUpdateId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
        expect(res.data).to.have.property('errors').that.is.an('array');
        expect(res.data.errors[0].msg).to.include('Тип устройства изменять нельзя');
    });

     it('should return 400 when trying to update forbidden fields (module)', async () => {
        const updates = { module: 'another_module' };
        const res = await axios.patch(`${API_URL}/devices/${deviceToUpdateId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
        expect(res.data).to.have.property('errors').that.is.an('array');
        expect(res.data.errors[0].msg).to.include('Модуль устройства изменять нельзя');
    });

    it('should return 400 for invalid data (e.g., empty name)', async () => {
        const updates = { name: "" };
        const res = await axios.patch(`${API_URL}/devices/${deviceToUpdateId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
        expect(res.data).to.have.property('errors').that.is.an('array');
        expect(res.data.errors[0].msg).to.include('Имя не может быть пустым');
    });

    it('should return 400 for invalid performance value', async () => {
        const updates = { performance: -100 };
        const res = await axios.patch(`${API_URL}/devices/${deviceToUpdateId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
        expect(res.data).to.have.property('errors').that.is.an('array');
        expect(res.data.errors[0].msg).to.include('Производительность должна быть положительным числом');
    });

     it('should return 400 when trying to remove required performance', async () => {
        const updates = { performance: null }; // Пытаемся удалить performance у irrigation
        const res = await axios.patch(`${API_URL}/devices/${deviceToUpdateId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
        expect(res.data).to.have.property('errors').that.is.an('array');
        expect(res.data.errors[0].msg).to.include('Поле "performance" обязательно для устройства типа "irrigation"');
    });

    it('should return 400 for invalid interface_config (based on interface type validation)', async () => {
         // Для нашего устройства с типом COM, поле com_port обязательно
        const updates = {
            interface_config: { baud_rate: 9600 } // Убираем com_port
        };
        const res = await axios.patch(`${API_URL}/devices/${deviceToUpdateId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
        expect(res.data.message).to.equal('Ошибка валидации конфигурации интерфейса');
        expect(res.data).to.have.property('errors').that.is.an('array');
        expect(res.data.errors[0]).to.include('Обязательное поле com_port отсутствует');
    });

    it('should return 404 when updating a non-existent device', async () => {
        const nonExistentId = uuidv4();
        const updates = { name: "Non Existent" };
        const res = await axios.patch(`${API_URL}/devices/${nonExistentId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(404);
        expect(res.data.message).to.equal('Устройство не найдено.');
    });
});

// --- Тесты создания устройств (переносим сюда для лучшей организации) ---
describe('Devices API - Create (POST /devices)', () => {
    let createdDeviceId;

    afterEach(async () => { // Удаляем устройство после каждого теста создания
        if (createdDeviceId) {
            try {
                await axios.delete(`${API_URL}/devices/${createdDeviceId}`, getHeaders());
            } catch (e) {
                if (e.response?.status !== 404) {
                   console.warn(`[Cleanup Create Tests] Ошибка удаления устройства ${createdDeviceId}: ${e.message}`);
                }
            }
            createdDeviceId = null;
        }
    });

    it('should create a new device with valid data', async () => {
        const deviceData = {
            type: 'sensor',
            name: `Create Test Sensor ${Date.now()}`,
            location: 'Creation Test Area',
            module: 'test_sensor_basic',
            interface_type: 'USB',
        };
        const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
        expect(res.status).to.equal(201);
        expect(res.data.id).to.be.a('string');
        createdDeviceId = res.data.id; // Сохраняем для afterEach
        expect(res.data.is_active).to.be.false; // Проверяем, что по умолчанию неактивно
    });

    it('should return 400 for missing required fields (e.g., name)', async () => {
        const deviceData = {
            type: 'sensor',
            // name отсутствует
            location: 'Missing Name Location',
            module: 'test_sensor_basic',
            interface_type: 'USB',
        };
         const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
         expect(res.status).to.equal(400);
         expect(res.data).to.have.property('errors').that.is.an('array');
    });

     it('should return 400 for invalid device type', async () => {
        const deviceData = {
            type: 'toaster', // Невалидный тип
            name: 'Invalid Type Device',
            location: 'Invalid Location',
            module: 'test_sensor_basic',
            interface_type: 'USB',
        };
        const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
        expect(res.status).to.equal(400);
        expect(res.data).to.have.property('errors').that.is.an('array');
        expect(res.data.errors[0].msg).to.include('Недопустимый тип устройства');
     });

     it('should return 400 for missing performance for lamp', async () => {
         const deviceData = {
             type: 'lamp',
             name: `Lamp No Perf ${Date.now()}`,
             location: 'Lamp Location',
             module: 'test_lamp_basic',
             interface_type: 'USB',
             // performance отсутствует
         };
         const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
         expect(res.status).to.equal(400);
         expect(res.data).to.have.property('errors').that.is.an('array');
         expect(res.data.errors[0].msg).to.include('Поле "performance" обязательно для устройства типа "lamp"');
     });

     it('should return 400 for invalid module for type', async () => {
         const deviceData = {
             type: 'sensor',
             name: `Sensor Invalid Module ${Date.now()}`,
             location: 'Sensor Location',
             module: 'test_lamp_basic', // Неверный модуль для сенсора
             interface_type: 'USB',
         };
         const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
         expect(res.status).to.equal(400);
         expect(res.data).to.have.property('errors').that.is.an('array');
         expect(res.data.errors[0].msg).to.include('Недопустимый модуль "test_lamp_basic" для типа устройства "sensor"');
     });
});

// --- Тесты удаления устройств (переносим сюда) ---
describe('Devices API - Delete (DELETE /devices/:id)', () => {
    let deviceToDeleteId;

    beforeEach(async function() { // Создаем перед каждым тестом удаления
        this.timeout(10000);
        const deviceData = { type: 'other', name: `Device To Delete ${Date.now()}`, location: 'Delete Area', module: 'test_chemical_sprayer', interface_type:'USB' };
        try {
           const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
           deviceToDeleteId = res.data.id;
        } catch (e) {
           console.error("Ошибка создания устройства в beforeEach:", e.response?.data || e.message);
           this.skip(); // Пропускаем тест, если не удалось создать
        }
    });

    afterEach(async function() { // Пытаемся удалить после каждого теста, если он не удалил сам
        this.timeout(10000);
        if (deviceToDeleteId) {
            try {
                await axios.delete(`${API_URL}/devices/${deviceToDeleteId}`, getHeaders());
            } catch (e) { /* Игнорируем ошибки, если тест уже удалил */}
            deviceToDeleteId = null;
        }
    });

    it('should delete an existing device with admin key', async () => {
        const res = await axios.delete(`${API_URL}/devices/${deviceToDeleteId}`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.message).to.equal('Устройство успешно удалено.');
        const checkId = deviceToDeleteId; // Сохраняем ID для проверки
        deviceToDeleteId = null; // Устройство удалено, сбрасываем ID

        // Проверяем, что устройство действительно удалено
        const checkRes = await axios.get(`${API_URL}/devices/${checkId}`, getHeaders(ADMIN_KEY));
        expect(checkRes.status).to.equal(404);

    });

    it('should delete an existing device with management key', async () => {
        const res = await axios.delete(`${API_URL}/devices/${deviceToDeleteId}`, getHeaders(MANAGEMENT_KEY));
        expect(res.status).to.equal(200);
        deviceToDeleteId = null;
    });

    it('should return 403 when deleting with read_only key', async () => {
        const res = await axios.delete(`${API_URL}/devices/${deviceToDeleteId}`, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(403);
    });

    it('should return 404 when deleting a non-existent device', async () => {
        const nonExistentId = uuidv4();
        const res = await axios.delete(`${API_URL}/devices/${nonExistentId}`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(404);
        expect(res.data.message).to.equal('Устройство не найдено.');
    });
});