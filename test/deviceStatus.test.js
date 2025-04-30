// test/deviceStatus.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [deviceStatus.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[deviceStatus.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

function getHeaders(apiKey = ADMIN_KEY) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

async function findOperationInHistoryWithRetry(deviceId, commandId, maxRetries = 8, initialDelayMs = 1000, retryDelayMs = 2000) {
    console.log(`[Test Helper Status] Ищем операцию с command_id=${commandId} для устройства ${deviceId}...`);
    await new Promise(resolve => setTimeout(resolve, initialDelayMs));
    for (let i = 0; i < maxRetries; i++) {
        console.log(`[Test Helper Status] Попытка ${i + 1}/${maxRetries} для поиска ${commandId}`);
        try {
            const historyRes = await axios.get(`${API_URL}/devices/${deviceId}/history?limit=50`, getHeaders());
            if (historyRes.status === 200 && historyRes.data.operations) {
                console.log(`[Test Helper Status] Попытка ${i + 1}: Получено ${historyRes.data.operations.length} записей истории.`);
                 const foundIds = historyRes.data.operations.map(op => op.command_id).filter(id => id != null).join(', ') || 'нет валидных ID';
                 console.log(`[Test Helper Status] Попытка ${i + 1}: Найденные ID: [${foundIds}]`);

                const operation = historyRes.data.operations.find(op => op.command_id === commandId);
                if (operation) {
                    console.log(`[Test Helper Status] Операция ${commandId} НАЙДЕНА на попытке ${i + 1}.`);
                    return operation;
                }
            } else {
                 console.warn(`[Test Helper Status] Не удалось получить историю на попытке ${i+1}: статус ${historyRes.status}`);
            }
        } catch (error) {
             console.warn(`[Test Helper Status] Ошибка при получении истории (попытка ${i + 1}): ${error.response?.status || error.message}`);
        }
        if (i < maxRetries - 1) {
             console.log(`[Test Helper Status] Повтор через ${retryDelayMs} мс...`);
             await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        }
    }
    console.error(`[Test Helper Status] Операция ${commandId} НЕ НАЙДЕНА после ${maxRetries} попыток.`);
    return null;
}

describe('Device Status and History API', function() {
  this.timeout(30000); // Общий таймаут для всех тестов в этом блоке

  let sensorDeviceId = null;
  let lampDeviceId = null;
  const sensorName = `Status Test Sensor ${Date.now()}`;
  const lampName = `Status Test Lamp ${Date.now()}`;

  before(async function() {
    this.timeout(30000); // Увеличим немного таймаут для before
    try {
      // Создание сенсора
      const sensorData = { type: 'sensor', name: sensorName, location: 'Test Room', module: 'test_sensor_basic', interface_type: 'USB' };
      const sensorRes = await axios.post(`${API_URL}/devices`, sensorData, getHeaders());
      expect(sensorRes.status).to.equal(201);
      sensorDeviceId = sensorRes.data.id;
      await axios.patch(`${API_URL}/devices/${sensorDeviceId}/activate`, {}, getHeaders());
      console.log(`Создан и активирован сенсор: ${sensorDeviceId}`);

      // Создание лампы
      const lampData = { type: 'lamp', name: lampName, location: 'Test Room', module: 'test_lamp_basic', interface_type: 'USB', performance: 100 };
      const lampRes = await axios.post(`${API_URL}/devices`, lampData, getHeaders());
      expect(lampRes.status).to.equal(201);
      lampDeviceId = lampRes.data.id;
      await axios.patch(`${API_URL}/devices/${lampDeviceId}/activate`, {}, getHeaders());
      console.log(`Создана и активирована лампа: ${lampDeviceId}`);

      // Отправляем команды для генерации истории
      const getStatusCmd = { command_type: 'getStatus' };
      const getDataCmd = { command_type: 'getData' };
      const turnOnCmd = { command_type: 'turnOn', parameters: { power: 50 } };
      const turnOffCmd = { command_type: 'turnOff' };

      console.log("Отправка команд для истории...");
      // Sensor
      await axios.post(`${API_URL}/devices/${sensorDeviceId}/commands`, getDataCmd, getHeaders());
      await new Promise(resolve => setTimeout(resolve, 500)); // Пауза
      await axios.post(`${API_URL}/devices/${sensorDeviceId}/commands`, getStatusCmd, getHeaders());
      await new Promise(resolve => setTimeout(resolve, 500));
      // Lamp
      await axios.post(`${API_URL}/devices/${lampDeviceId}/commands`, turnOnCmd, getHeaders());
      await new Promise(resolve => setTimeout(resolve, 500));
      await axios.post(`${API_URL}/devices/${lampDeviceId}/commands`, getStatusCmd, getHeaders()); // Get status while ON
      await new Promise(resolve => setTimeout(resolve, 500));
      await axios.post(`${API_URL}/devices/${lampDeviceId}/commands`, turnOffCmd, getHeaders());
      await new Promise(resolve => setTimeout(resolve, 500));
      // --- ДОБАВЛЕНО ---
      // Запрашиваем статус лампы ПОСЛЕ выключения, чтобы он был последним в истории
      await axios.post(`${API_URL}/devices/${lampDeviceId}/commands`, getStatusCmd, getHeaders());
      console.log("Команды отправлены. Ожидание обработки...");
      await new Promise(resolve => setTimeout(resolve, 6000)); // Увеличим ожидание

    } catch (error) {
      console.error("Критическая ошибка в before hook:", error.response?.data || error.message);
      // Попытка удалить устройства, если они были созданы
       if (sensorDeviceId) { try { await axios.delete(`${API_URL}/devices/${sensorDeviceId}`, getHeaders()); } catch(e){} }
       if (lampDeviceId) { try { await axios.delete(`${API_URL}/devices/${lampDeviceId}`, getHeaders()); } catch(e){} }
      throw error; // Пробрасываем ошибку, чтобы тест упал
    }
  });

  after(async function() {
    this.timeout(15000); // Таймаут для after
    console.log('[Cleanup deviceStatus.test.js] Удаление тестовых устройств...');
    if (sensorDeviceId) {
      try { await axios.delete(`${API_URL}/devices/${sensorDeviceId}`, getHeaders()); } catch (e) { console.warn(`Cleanup warn (sensor): ${e.message}`); }
    }
    if (lampDeviceId) {
      try { await axios.delete(`${API_URL}/devices/${lampDeviceId}`, getHeaders()); } catch (e) { console.warn(`Cleanup warn (lamp): ${e.message}`); }
    }
    console.log('[Cleanup deviceStatus.test.js] Удаление завершено.');
  });

  describe('GET /devices/{id}/status', () => {
    // Тест для сенсора остается без изменений
    it('should get the last status for the sensor', async () => {
      const res = await axios.get(`${API_URL}/devices/${sensorDeviceId}/status`, getHeaders());
      expect(res.status).to.equal(200);
      expect(res.data.device_id).to.equal(sensorDeviceId);
      expect(res.data.device_type).to.equal('sensor');
      expect(res.data).to.have.property('status');
      expect(res.data.status).to.have.property('is_available');
    });

    // --- ИЗМЕНЕННЫЙ ТЕСТ ---
    it('should get the last status for the lamp (should be off)', async () => {
      // Теперь мы ожидаем статус, возвращенный командой getStatus
      const res = await axios.get(`${API_URL}/devices/${lampDeviceId}/status`, getHeaders());
      expect(res.status).to.equal(200);
      expect(res.data.device_id).to.equal(lampDeviceId);
      expect(res.data.device_type).to.equal('lamp');
      expect(res.data).to.have.property('status');
      // Теперь проверяем поля напрямую в объекте status, т.к. последняя команда была getStatus
      expect(res.data.status).to.have.property('is_active', false);
      expect(res.data.status).to.have.property('power', 0);
      expect(res.data.status).to.have.property('status', 'Off');
    });

    it('should return 404 if no status history exists for a device', async () => {
        // Создаем новое устройство без отправки команд
        const newDeviceData = { type: 'sensor', name: `No Status Sensor ${Date.now()}`, location: 'Nowhere', module: 'test_sensor_basic', interface_type: 'USB' };
        const newDevRes = await axios.post(`${API_URL}/devices`, newDeviceData, getHeaders());
        const newDeviceId = newDevRes.data.id;
        await axios.patch(`${API_URL}/devices/${newDeviceId}/activate`, {}, getHeaders());

        try {
            await axios.get(`${API_URL}/devices/${newDeviceId}/status`, getHeaders());
            throw new Error('Request should have failed with 404');
        } catch (error) {
            expect(error.response.status).to.equal(404);
            expect(error.response.data.message).to.include('Статус устройства не найден');
        } finally {
            // Очистка
            await axios.delete(`${API_URL}/devices/${newDeviceId}`, getHeaders());
        }
    });
  });

  describe('GET /devices/{id}/history', () => {
    it('should get operation history for the sensor (default pagination)', async () => {
      const res = await axios.get(`${API_URL}/devices/${sensorDeviceId}/history`, getHeaders());
      expect(res.status).to.equal(200);
      expect(res.data.device.id).to.equal(sensorDeviceId);
      expect(res.data).to.have.property('operations').that.is.an('array');
      expect(res.data.total).to.be.at.least(2); // Должны быть getData и getStatus
      expect(res.data.limit).to.equal(10);
      expect(res.data.offset).to.equal(0);
    });

    it('should get operation history for the lamp with pagination', async () => {
      const res = await axios.get(`${API_URL}/devices/${lampDeviceId}/history?limit=2&offset=1`, getHeaders());
      expect(res.status).to.equal(200);
      expect(res.data.device.id).to.equal(lampDeviceId);
      expect(res.data.operations).to.be.an('array').with.lengthOf.at.most(2);
      expect(res.data.total).to.be.at.least(3); // turnOn, getStatus, turnOff
      expect(res.data.limit).to.equal(2);
      expect(res.data.offset).to.equal(1);
    });

    it('should filter history by operation_type (lamps)', async () => {
      const res = await axios.get(`${API_URL}/devices/${lampDeviceId}/history?operation_type=lamps`, getHeaders());
      expect(res.status).to.equal(200);
      expect(res.data.operations).to.be.an('array');
      expect(res.data.total).to.be.at.least(2); // turnOn и turnOff
      res.data.operations.forEach(op => {
        expect(op.operation_type).to.equal('lamps');
      });
    });

     it('should filter history by operation_type (sensor)', async () => {
      const res = await axios.get(`${API_URL}/devices/${sensorDeviceId}/history?operation_type=sensor`, getHeaders());
      expect(res.status).to.equal(200);
      expect(res.data.operations).to.be.an('array');
       // Может быть > 2, если getData/getStatus вызывались еще раз
      expect(res.data.total).to.be.at.least(2);
      res.data.operations.forEach(op => {
        expect(op.operation_type).to.equal('sensor');
      });
    });

    it('should filter history for operations with status_data', async () => {
      // У сенсора и getStatus и getData возвращают status_data
      const resSensor = await axios.get(`${API_URL}/devices/${sensorDeviceId}/history?with_status=true`, getHeaders());
      expect(resSensor.status).to.equal(200);
      expect(resSensor.data.operations).to.be.an('array');
      expect(resSensor.data.total).to.be.at.least(2);
      resSensor.data.operations.forEach(op => {
        expect(op.status_data).to.not.be.null;
        expect(op.status_data).to.be.an('object');
      });

      // У лампы только getStatus возвращает status_data (по текущей логике модулей)
       const resLamp = await axios.get(`${API_URL}/devices/${lampDeviceId}/history?with_status=true`, getHeaders());
       expect(resLamp.status).to.equal(200);
       expect(resLamp.data.operations).to.be.an('array');
       expect(resLamp.data.total).to.be.at.least(1); // Как минимум один getStatus
       resLamp.data.operations.forEach(op => {
           expect(op.status_data).to.not.be.null;
           expect(op.status_data).to.be.an('object');
           // Дополнительно проверим, что это именно getStatus (хотя фильтр не по команде)
           // expect(op.parameters).to.deep.equal({}); // Параметры у getStatus пустые
       });
    });

    it('should return empty array if no history matches filters', async () => {
      const res = await axios.get(`${API_URL}/devices/${sensorDeviceId}/history?operation_type=irrigation`, getHeaders());
      expect(res.status).to.equal(200);
      expect(res.data.operations).to.be.an('array').with.lengthOf(0);
      expect(res.data.total).to.equal(0);
    });
  });
});