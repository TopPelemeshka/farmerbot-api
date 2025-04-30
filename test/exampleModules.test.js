// test/exampleModules.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid'); // Для генерации command_id

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [exampleModules.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[exampleModules.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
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
     timeout: 25000 // Увеличим таймаут для всех запросов
  };
}

// --- Вспомогательная функция для повторной проверки истории ---
async function findOperationInHistoryWithRetry(deviceId, commandId, maxRetries = 10, initialDelayMs = 1500, retryDelayMs = 2500) {
    console.log(`[Test Helper Example] Ищем операцию с command_id=${commandId} для устройства ${deviceId}...`);
    await new Promise(resolve => setTimeout(resolve, initialDelayMs));
    for (let i = 0; i < maxRetries; i++) {
        console.log(`[Test Helper Example] Попытка ${i + 1}/${maxRetries} для поиска ${commandId}`);
        try {
            const historyRes = await axios.get(`${API_URL}/devices/${deviceId}/history?limit=50`, getHeaders());
            if (historyRes.status === 200 && historyRes.data.operations) {
                console.log(`[Test Helper Example] Попытка ${i + 1}: Получено ${historyRes.data.operations.length} записей истории.`);
                 const foundIds = historyRes.data.operations.map(op => op.command_id).filter(id => id != null).join(', ') || 'нет валидных ID';
                 console.log(`[Test Helper Example] Попытка ${i + 1}: Найденные ID: [${foundIds}]`);

                const operation = historyRes.data.operations.find(op => op.command_id === commandId);
                if (operation) {
                    console.log(`[Test Helper Example] Операция ${commandId} НАЙДЕНА на попытке ${i + 1}.`);
                    return operation;
                }
            } else {
                 console.warn(`[Test Helper Example] Не удалось получить историю на попытке ${i+1}: статус ${historyRes.status}`);
            }
        } catch (error) {
             console.warn(`[Test Helper Example] Ошибка при получении истории (попытка ${i + 1}): ${error.response?.status || error.message}`);
        }
        if (i < maxRetries - 1) {
             console.log(`[Test Helper Example] Повтор через ${retryDelayMs} мс...`);
             await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        }
    }
    console.error(`[Test Helper Example] Операция ${commandId} НЕ НАЙДЕНА после ${maxRetries} попыток.`);
    return null;
}

// --- Основной блок тестов ---
describe('Example Module Commands API', function() {
  this.timeout(90000); // Общий таймаут для всех тестов в блоке

  const devicesToCreate = [
    { type: 'sensor', name: `Example USB Temp ${Date.now()}`, location: 'Example Area 1', module: 'example_usb_temp', interface_type: 'USB', interface_config: { vendor_id: '0x1234', product_id: '0x5678' } },
    { type: 'sensor', name: `Example COM Light ${Date.now()}`, location: 'Example Area 2', module: 'example_com_light', interface_type: 'COM', interface_config: { com_port: 'COM99', baud_rate: 9600 } }, // Используем несуществующий порт для имитации
    { type: 'irrigation', name: `Example RS485 Pump ${Date.now()}`, location: 'Example Area 3', module: 'example_rs485_pump', interface_type: 'RS485', interface_config: { device_address: 5 }, performance: 1000 }, // Добавим performance
    { type: 'lamp', name: `Example GPIO Relay ${Date.now()}`, location: 'Example Area 4', module: 'example_gpio_relay', interface_type: 'GPIO', interface_config: { gpio_pin: 17, invert_logic: false }, performance: 100 }, // Добавим performance
    { type: 'other', name: `Example Window Actuator ${Date.now()}`, location: 'Example Area 5', module: 'example_window_actuator', interface_type: 'GPIO', interface_config: { open_pin: 23, close_pin: 24 } }
  ];
  const createdDeviceIds = {}; // { moduleName: id }

  before(async function() {
    this.timeout(45000); // Таймаут для before
    console.log("[Example Modules Test Setup] Создание и активация тестовых устройств...");
    for (const deviceData of devicesToCreate) {
      const moduleName = deviceData.module;
      try {
        // Очистка старых устройств с таким же именем
        try {
            const getRes = await axios.get(`${API_URL}/devices`, getHeaders());
            const oldDevice = getRes.data.find(d => d.name === deviceData.name);
            if (oldDevice) {
                console.log(`  - Найдено старое устройство ${oldDevice.name}, удаляем...`);
                await axios.delete(`${API_URL}/devices/${oldDevice.id}`, getHeaders());
            }
        } catch(e) { console.warn(`  - Не удалось проверить/удалить старое устройство ${deviceData.name}: ${e.message}`); }

        // Создание
        const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
        if (res.status !== 201) {
             console.error(`  - Ошибка создания ${moduleName}: Статус ${res.status}`, res.data);
             continue;
        }
        const deviceId = res.data.id;
        createdDeviceIds[moduleName] = deviceId; // Сохраняем по имени модуля

        // Активация
        await axios.patch(`${API_URL}/devices/${deviceId}/activate`, {}, getHeaders());
        console.log(`  - ${deviceData.type} (${moduleName}): ${deviceId} создан и активирован.`);
      } catch (error) {
        console.error(`  - КРИТИЧЕСКАЯ ОШИБКА создания/активации ${moduleName}:`, error.response?.data || error.message);
        // Не прерываем весь setup, если одно устройство не создалось
      }
    }
    await new Promise(resolve => setTimeout(resolve, 2000)); // Пауза после создания
    console.log("[Example Modules Test Setup] Завершено.");
  });

  after(async function() {
    this.timeout(30000); // Таймаут для after
    console.log("[Example Modules Test Cleanup] Удаление тестовых устройств...");
    for (const moduleName in createdDeviceIds) {
      const deviceId = createdDeviceIds[moduleName];
      try {
        await axios.delete(`${API_URL}/devices/${deviceId}`, getHeaders());
        console.log(`  - ${moduleName}: ${deviceId} удален.`);
      } catch (error) {
        if (!error.response || error.response.status !== 404) {
            console.warn(`  - Ошибка удаления ${moduleName} (${deviceId}):`, error.response?.data || error.message);
        }
      }
    }
    console.log("[Example Modules Test Cleanup] Завершено.");
  });

  // --- Тесты для example_usb_temp ---
  describe('Example USB Temp Sensor (example_usb_temp)', () => {
    const moduleName = 'example_usb_temp';

    it('should execute getData command', async () => {
      const deviceId = createdDeviceIds[moduleName];
      expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

      const commandData = { command_type: 'getData', parameters: {} };
      const commandId = uuidv4(); // Генерируем ID
      const commandPayload = { ...commandData, command_id: commandId };

      const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
      expect(res.status).to.equal(200);

      const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
      expect(executedOp, `getData operation not found in history for ${moduleName}`).to.exist;
      expect(executedOp.success).to.be.true;
      expect(executedOp.status_data).to.have.property('temperature').that.is.a('number');
    });

    it('should execute getStatus command', async () => {
        const deviceId = createdDeviceIds[moduleName];
        expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

        const commandData = { command_type: 'getStatus', parameters: {} };
        const commandId = uuidv4();
        const commandPayload = { ...commandData, command_id: commandId };

        const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
        expect(res.status).to.equal(200);

        const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
        expect(executedOp, `getStatus operation not found in history for ${moduleName}`).to.exist;
        expect(executedOp.success).to.be.true;
        expect(executedOp.status_data).to.have.property('is_available').that.is.a('boolean');
        expect(executedOp.status_data).to.have.property('interface_type', 'USB');
      });
  });

  // --- Тесты для example_com_light ---
  describe('Example COM Light Sensor (example_com_light)', () => {
    const moduleName = 'example_com_light';

    it('should execute getData command', async () => {
      const deviceId = createdDeviceIds[moduleName];
      expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

      const commandData = { command_type: 'getData', parameters: {} };
      const commandId = uuidv4();
      const commandPayload = { ...commandData, command_id: commandId };

      const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
      expect(res.status).to.equal(200);

      const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
      expect(executedOp, `getData operation not found in history for ${moduleName}`).to.exist;
      expect(executedOp.success).to.be.true;
      expect(executedOp.status_data).to.have.property('light_intensity').that.is.a('number');
    });

    it('should execute getStatus command', async () => {
        const deviceId = createdDeviceIds[moduleName];
        expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

        const commandData = { command_type: 'getStatus', parameters: {} };
        const commandId = uuidv4();
        const commandPayload = { ...commandData, command_id: commandId };

        const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
        expect(res.status).to.equal(200);

        const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
        expect(executedOp, `getStatus operation not found in history for ${moduleName}`).to.exist;
        expect(executedOp.success).to.be.true;
        expect(executedOp.status_data).to.have.property('is_available').that.is.a('boolean');
        expect(executedOp.status_data).to.have.property('interface_type', 'COM');
        expect(executedOp.status_data).to.have.property('port', 'COM99'); // Проверяем порт из конфига
      });
  });

  // --- Тесты для example_rs485_pump ---
  describe('Example RS485 Pump (example_rs485_pump)', () => {
    const moduleName = 'example_rs485_pump';

    it('should execute turnOn command', async () => {
      const deviceId = createdDeviceIds[moduleName];
      expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

      const commandData = { command_type: 'turnOn', parameters: { power: 75 } }; // Тест с параметром
      const commandId = uuidv4();
      const commandPayload = { ...commandData, command_id: commandId };

      const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
      expect(res.status).to.equal(200);

      const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
      expect(executedOp, `turnOn operation not found in history for ${moduleName}`).to.exist;
      expect(executedOp.success).to.be.true;
      expect(executedOp.status_data).to.have.property('state');
      expect(executedOp.status_data.state).to.have.property('is_active', true);
      expect(executedOp.status_data.state).to.have.property('speed_percent', 75);
    });

    it('should execute setSpeed command', async () => {
      const deviceId = createdDeviceIds[moduleName];
      expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

      const commandData = { command_type: 'setSpeed', parameters: { speed: 50 } };
      const commandId = uuidv4();
      const commandPayload = { ...commandData, command_id: commandId };

      const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
      expect(res.status).to.equal(200);

      const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
      expect(executedOp, `setSpeed operation not found in history for ${moduleName}`).to.exist;
      expect(executedOp.success).to.be.true;
      expect(executedOp.status_data).to.have.property('state');
      expect(executedOp.status_data.state).to.have.property('is_active', true);
      expect(executedOp.status_data.state).to.have.property('speed_percent', 50);
    });

    it('should execute getStatus command (after setSpeed)', async () => {
        const deviceId = createdDeviceIds[moduleName];
        expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

        const commandData = { command_type: 'getStatus', parameters: {} };
        const commandId = uuidv4();
        const commandPayload = { ...commandData, command_id: commandId };

        const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
        expect(res.status).to.equal(200);

        const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
        expect(executedOp, `getStatus operation not found in history for ${moduleName}`).to.exist;
        expect(executedOp.success).to.be.true;
        expect(executedOp.status_data).to.have.property('is_active', true); // Должен быть активен после setSpeed
        expect(executedOp.status_data).to.have.property('speed_percent', 50); // Скорость должна сохраниться
        expect(executedOp.status_data).to.have.property('device_address', 5); // Проверка адреса из конфига
    });

    it('should execute turnOff command', async () => {
        const deviceId = createdDeviceIds[moduleName];
        expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

        const commandData = { command_type: 'turnOff', parameters: {} };
        const commandId = uuidv4();
        const commandPayload = { ...commandData, command_id: commandId };

        const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
        expect(res.status).to.equal(200);

        const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
        expect(executedOp, `turnOff operation not found in history for ${moduleName}`).to.exist;
        expect(executedOp.success).to.be.true;
        expect(executedOp.status_data).to.have.property('state');
        expect(executedOp.status_data.state).to.have.property('is_active', false);
        expect(executedOp.status_data.state).to.have.property('speed_percent', 0);
    });
  });

  // --- Тесты для example_gpio_relay ---
  describe('Example GPIO Relay (example_gpio_relay)', () => {
    const moduleName = 'example_gpio_relay';

    it('should execute turnOn command', async () => {
      const deviceId = createdDeviceIds[moduleName];
      expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

      const commandData = { command_type: 'turnOn', parameters: {} };
      const commandId = uuidv4();
      const commandPayload = { ...commandData, command_id: commandId };

      const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
      expect(res.status).to.equal(200);

      const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
      expect(executedOp, `turnOn operation not found in history for ${moduleName}`).to.exist;
      expect(executedOp.success).to.be.true;
      expect(executedOp.status_data).to.have.property('state');
      expect(executedOp.status_data.state).to.have.property('is_active', true);
    });

    it('should execute getStatus command (after turnOn)', async () => {
        const deviceId = createdDeviceIds[moduleName];
        expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

        const commandData = { command_type: 'getStatus', parameters: {} };
        const commandId = uuidv4();
        const commandPayload = { ...commandData, command_id: commandId };

        const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
        expect(res.status).to.equal(200);

        const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
        expect(executedOp, `getStatus operation not found in history for ${moduleName}`).to.exist;
        expect(executedOp.success).to.be.true;
        expect(executedOp.status_data).to.have.property('is_active', true);
        expect(executedOp.status_data).to.have.property('pin_state', 1); // Ожидаем HIGH (неинвертированная логика)
        expect(executedOp.status_data).to.have.property('gpio_pin', 17);
    });

     it('should execute turnOff command', async () => {
        const deviceId = createdDeviceIds[moduleName];
        expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

        const commandData = { command_type: 'turnOff', parameters: {} };
        const commandId = uuidv4();
        const commandPayload = { ...commandData, command_id: commandId };

        const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
        expect(res.status).to.equal(200);

        const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
        expect(executedOp, `turnOff operation not found in history for ${moduleName}`).to.exist;
        expect(executedOp.success).to.be.true;
        expect(executedOp.status_data).to.have.property('state');
        expect(executedOp.status_data.state).to.have.property('is_active', false);
    });
  });

  // --- Тесты для example_window_actuator ---
  describe('Example Window Actuator (example_window_actuator)', () => {
    const moduleName = 'example_window_actuator';

    it('should execute openWindow command', async () => {
      const deviceId = createdDeviceIds[moduleName];
      expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

      const commandData = { command_type: 'openWindow', parameters: {} };
      const commandId = uuidv4();
      const commandPayload = { ...commandData, command_id: commandId };

      const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
      expect(res.status).to.equal(200);

      const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
      expect(executedOp, `openWindow operation not found in history for ${moduleName}`).to.exist;
      expect(executedOp.success).to.be.true;
      expect(executedOp.status_data).to.have.property('message', 'Начато открытие форточки.');
      expect(executedOp.status_data).to.have.property('status', 'opening');
    });

    it('should execute getStatus command (during opening/open)', async () => {
        const deviceId = createdDeviceIds[moduleName];
        expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

        // Небольшая пауза, чтобы дать время имитации сработать
        await new Promise(resolve => setTimeout(resolve, 1500));

        const commandData = { command_type: 'getStatus', parameters: {} };
        const commandId = uuidv4();
        const commandPayload = { ...commandData, command_id: commandId };

        const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
        expect(res.status).to.equal(200);

        const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
        expect(executedOp, `getStatus operation not found in history for ${moduleName}`).to.exist;
        expect(executedOp.success).to.be.true;
        expect(executedOp.status_data).to.have.property('position_percent').that.is.a('number');
        // Статус может быть 'opening' или 'open' в зависимости от времени
        expect(executedOp.status_data).to.have.property('status').that.is.oneOf(['opening', 'open']);
    });

    it('should execute stopWindow command', async () => {
        const deviceId = createdDeviceIds[moduleName];
        expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

        const commandData = { command_type: 'stopWindow', parameters: {} };
        const commandId = uuidv4();
        const commandPayload = { ...commandData, command_id: commandId };

        const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
        expect(res.status).to.equal(200);

        const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
        expect(executedOp, `stopWindow operation not found in history for ${moduleName}`).to.exist;
        expect(executedOp.success).to.be.true;
        expect(executedOp.status_data).to.have.property('message', 'Движение форточки остановлено.');
        expect(executedOp.status_data).to.have.property('status', 'stopped');
    });

    it('should execute closeWindow command', async () => {
        const deviceId = createdDeviceIds[moduleName];
        expect(deviceId, `Device ID for ${moduleName} not found`).to.exist;

        const commandData = { command_type: 'closeWindow', parameters: {} };
        const commandId = uuidv4();
        const commandPayload = { ...commandData, command_id: commandId };

        const res = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandPayload, getHeaders());
        expect(res.status).to.equal(200);

        const executedOp = await findOperationInHistoryWithRetry(deviceId, res.data.command.command_id);
        expect(executedOp, `closeWindow operation not found in history for ${moduleName}`).to.exist;
        expect(executedOp.success).to.be.true;
        expect(executedOp.status_data).to.have.property('message', 'Начато закрытие форточки.');
        expect(executedOp.status_data).to.have.property('status', 'closing');
    });
  });

});