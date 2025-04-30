// test/moduleCommands.test.js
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
    console.warn('WARN [moduleCommands.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[moduleCommands.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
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
     timeout: 20000 // Увеличим таймаут для всех запросов
  };
}

async function findOperationInHistoryWithRetry(deviceId, commandId, maxRetries = 8, initialDelayMs = 1500, retryDelayMs = 2500) {
    console.log(`[Test Helper ModuleCmd] Ищем операцию с command_id=${commandId} для устройства ${deviceId}...`);
    await new Promise(resolve => setTimeout(resolve, initialDelayMs));
    for (let i = 0; i < maxRetries; i++) {
        console.log(`[Test Helper ModuleCmd] Попытка ${i + 1}/${maxRetries} для поиска ${commandId}`);
        try {
            const historyRes = await axios.get(`${API_URL}/devices/${deviceId}/history?limit=50`, getHeaders());
            if (historyRes.status === 200 && historyRes.data.operations) {
                console.log(`[Test Helper ModuleCmd] Попытка ${i + 1}: Получено ${historyRes.data.operations.length} записей истории.`);
                 const foundIds = historyRes.data.operations.map(op => op.command_id).filter(id => id != null).join(', ') || 'нет валидных ID';
                 console.log(`[Test Helper ModuleCmd] Попытка ${i + 1}: Найденные ID: [${foundIds}]`);

                const operation = historyRes.data.operations.find(op => op.command_id === commandId);
                if (operation) {
                    console.log(`[Test Helper ModuleCmd] Операция ${commandId} НАЙДЕНА на попытке ${i + 1}.`);
                    return operation;
                }
            } else {
                 console.warn(`[Test Helper ModuleCmd] Не удалось получить историю на попытке ${i+1}: статус ${historyRes.status}`);
            }
        } catch (error) {
             console.warn(`[Test Helper ModuleCmd] Ошибка при получении истории (попытка ${i + 1}): ${error.response?.status || error.message}`);
        }
        if (i < maxRetries - 1) {
             console.log(`[Test Helper ModuleCmd] Повтор через ${retryDelayMs} мс...`);
             await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        }
    }
    console.error(`[Test Helper ModuleCmd] Операция ${commandId} НЕ НАЙДЕНА после ${maxRetries} попыток.`);
    return null;
}

describe('Module Specific Commands API', function() {
  this.timeout(60000); // Общий таймаут для всех тестов в блоке

  const devicesToCreate = [
    { type: 'sensor', name: `ModCmd Soil Sensor ${Date.now()}`, location: 'Soil Test Area', module: 'test_sensor_soil', interface_type: 'USB' },
    { type: 'irrigation', name: `ModCmd Irrigation ${Date.now()}`, location: 'Irrigation Zone', module: 'test_irrigation_basic', interface_type: 'USB', performance: 1000 },
    { type: 'ventilation', name: `ModCmd Ventilation ${Date.now()}`, location: 'Ventilation Duct', module: 'test_ventilation_basic', interface_type: 'USB', performance: 1500 },
    { type: 'manipulator', name: `ModCmd Manipulator ${Date.now()}`, location: 'Manipulator Station', module: 'test_manipulator_basic', interface_type: 'USB' }
  ];
  const createdDeviceIds = {}; // { type: id }

  before(async function() {
    this.timeout(30000); // Таймаут для before
    console.log("[Module Commands Test Setup] Создание и активация тестовых устройств...");
    for (const deviceData of devicesToCreate) {
      try {
        const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
        if (res.status !== 201) {
             console.error(`  - Ошибка создания ${deviceData.type}: Статус ${res.status}`, res.data);
             continue;
        }
        const deviceId = res.data.id;
        createdDeviceIds[deviceData.type] = deviceId;
        await axios.patch(`${API_URL}/devices/${deviceId}/activate`, {}, getHeaders());
        console.log(`  - ${deviceData.type} (${deviceData.module}): ${deviceId} создан и активирован.`);
      } catch (error) {
        console.error(`  - Ошибка создания/активации ${deviceData.type}:`, error.response?.data || error.message);
      }
    }
    await new Promise(resolve => setTimeout(resolve, 2000)); // Пауза после создания
    console.log("[Module Commands Test Setup] Завершено.");
  });

  after(async function() {
    this.timeout(20000); // Таймаут для after
    console.log("[Module Commands Test Cleanup] Удаление тестовых устройств...");
    for (const type in createdDeviceIds) {
      const deviceId = createdDeviceIds[type];
      try {
        await axios.delete(`${API_URL}/devices/${deviceId}`, getHeaders());
        console.log(`  - ${type}: ${deviceId} удален.`);
      } catch (error) {
        if (!error.response || error.response.status !== 404) {
            console.warn(`  - Ошибка удаления ${type} (${deviceId}):`, error.response?.data || error.message);
        }
      }
    }
    console.log("[Module Commands Test Cleanup] Завершено.");
  });

  // Тест для test_sensor_soil
  it('should get data from test_sensor_soil', async function() {
    const deviceId = createdDeviceIds['sensor'];
    expect(deviceId, "Soil sensor device ID not available").to.exist;

    const commandData = { command_type: 'getData' };
    const commandId = uuidv4();
    const commandPayload = { ...commandData, command_id: commandId };

    const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
    expect(res.status).to.equal(200);

    const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
    expect(executedOp, "getData operation not found in history for soil sensor").to.exist;
    expect(executedOp.success).to.be.true;
    expect(executedOp.status_data).to.have.property('soil_ph').that.is.a('number');
    expect(executedOp.status_data).to.have.property('soil_moisture').that.is.a('number');
  });

  // Тест для test_irrigation_basic
  it('should execute waterVolume command for test_irrigation_basic', async function() {
    const deviceId = createdDeviceIds['irrigation'];
    expect(deviceId, "Irrigation device ID not available").to.exist;

    const volume = 250;
    const commandData = { command_type: 'waterVolume', parameters: { volume } };
    const commandId = uuidv4();
    const commandPayload = { ...commandData, command_id: commandId };

    const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
    expect(res.status).to.equal(200);

    const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
    expect(executedOp, "waterVolume operation not found in history for irrigation").to.exist;
    expect(executedOp.success).to.be.true;
    expect(executedOp.status_data).to.have.property('message').that.includes(`Полив ${volume} мл запущен`);
    expect(executedOp.status_data).to.have.property('state');
    expect(executedOp.status_data.state).to.have.property('watering_volume', volume);
  });

  // ----- ИСПРАВЛЕННЫЙ ТЕСТ ДЛЯ ВЕНТИЛЯЦИИ -----
  it('should execute turnOn with power for test_ventilation_basic', async function() {
    const deviceId = createdDeviceIds['ventilation'];
    expect(deviceId, "Ventilation device ID not available").to.exist;

    const power = 75;
    const turnOnCommandData = { command_type: 'turnOn', parameters: { power } };
    const turnOnCommandId = uuidv4();
    const turnOnPayload = { ...turnOnCommandData, command_id: turnOnCommandId };

    // Отправляем команду turnOn
    const turnOnRes = await axios.post(`${API_URL}/devices/${deviceId}/commands`, turnOnPayload, getHeaders());
    expect(turnOnRes.status).to.equal(200);

    // Ждем и проверяем результат команды turnOn в истории
    const turnOnExecutedOp = await findOperationInHistoryWithRetry(deviceId, turnOnRes.data.command.command_id);
    expect(turnOnExecutedOp, "turnOn operation not found in history for ventilation").to.exist;
    expect(turnOnExecutedOp.success).to.be.true;
    expect(turnOnExecutedOp.status_data).to.have.property('state');
    expect(turnOnExecutedOp.status_data.state).to.have.property('is_active', true);
    expect(turnOnExecutedOp.status_data.state).to.have.property('power', power);

    // Отправляем команду getStatus ПОСЛЕ turnOn
    const getStatusCommandData = { command_type: 'getStatus' };
    const getStatusCommandId = uuidv4();
    const getStatusPayload = { ...getStatusCommandData, command_id: getStatusCommandId };
    console.log(`[Test turnOn Ventilation] Sending getStatus command (ID: ${getStatusCommandId}) after turnOn.`);
    const getStatusRes = await axios.post(`${API_URL}/devices/${deviceId}/commands`, getStatusPayload, getHeaders());
    expect(getStatusRes.status).to.equal(200);

    // Ждем и проверяем результат команды getStatus в истории
    const getStatusExecutedOp = await findOperationInHistoryWithRetry(deviceId, getStatusRes.data.command.command_id);
    expect(getStatusExecutedOp, "getStatus operation (after turnOn) not found in history for ventilation").to.exist;
    expect(getStatusExecutedOp.success).to.be.true;
    expect(getStatusExecutedOp.status_data).to.have.property('is_active', true);
    expect(getStatusExecutedOp.status_data).to.have.property('power', power);

    // Проверяем эндпоинт /status, он должен вернуть данные от последней команды getStatus
    console.log(`[Test turnOn Ventilation] Checking /status endpoint after getStatus command.`);
    const finalStatusRes = await axios.get(`${API_URL}/devices/${deviceId}/status`, getHeaders());
    expect(finalStatusRes.status).to.equal(200);
    expect(finalStatusRes.data, "Response data from /status endpoint is missing").to.exist;
    expect(finalStatusRes.data.status, "Response data.status from /status endpoint is missing").to.exist;
    // Проверяем поля напрямую в finalStatusRes.data.status
    expect(finalStatusRes.data.status.is_active).to.be.true; // Ошибка была здесь
    expect(finalStatusRes.data.status.power).to.equal(power);
    expect(finalStatusRes.data.status).to.have.property('current_rpm').that.is.a('number');
  });
  // ----- КОНЕЦ ИСПРАВЛЕННОГО ТЕСТА -----

  // Тест для test_manipulator_basic
  it('should execute moveToPosition for test_manipulator_basic', async function() {
      this.timeout(30000); // Увеличиваем таймаут для этого теста
    const deviceId = createdDeviceIds['manipulator'];
    expect(deviceId, "Manipulator device ID not available").to.exist;

    const position = { x: 50.5, y: 20.1, z: 10.0 };
    const commandData = { command_type: 'moveToPosition', parameters: position };
    const commandId = uuidv4();
    const commandPayload = { ...commandData, command_id: commandId };

    const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
    expect(res.status).to.equal(200);

    const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
    expect(executedOp, "moveToPosition operation not found in history for manipulator").to.exist;
    expect(executedOp.success).to.be.true;
    expect(executedOp.status_data).to.have.property('message').that.includes('завершено');
    expect(executedOp.status_data).to.have.property('final_position');
    expect(executedOp.status_data.final_position).to.deep.equal(position);
  });

});