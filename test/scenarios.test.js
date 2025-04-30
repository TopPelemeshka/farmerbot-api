// test/scenarios.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env --- (остается без изменений)
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' }; // Используем ключи из .env.txt
  if (!apiKeysEnv) {
    console.warn('WARN [scenarios.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[scenarios.test.js] Используемые ключи - Admin: ${keys.admin?.substring(0, 4)}..., Management: ${keys.management?.substring(0, 4)}..., ReadOnly: ${keys.read_only?.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

function getHeaders(apiKey) {
  if (!apiKey) {
     console.error("[ERROR] Попытка использовать неопределенный API ключ в getHeaders!");
     throw new Error("API ключ не определен для getHeaders");
  }
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
     timeout: 15000 // Таймаут для запросов
  };
}

// --- Тестовые данные --- (остаются без изменений)
const testDeviceIdTemp = 'a1b3e840-e29b-41d4-a716-111111110001';
const testDeviceIdLamp = 'a1b3e840-e29b-41d4-a716-222222220002';

const baseTriggerConditions = {
  operator: "AND",
  conditions: [
    { type: "device_data", device_id: testDeviceIdTemp, data_field: "temperature", operator: ">", value: 25 },
    { type: "interval", interval_minutes: 30 }
  ]
};

const baseActionSequence = [
  { type: "command", device_id: testDeviceIdLamp, command_type: "turnOn", parameters: { power: 80 } },
  { type: "delay", duration_seconds: 10 },
  { type: "command", device_id: testDeviceIdLamp, command_type: "turnOff" }
];


// --- Основной блок тестов ---
describe('Scenarios API', function() {
  this.timeout(25000); // Общий таймаут для всех тестов

  let mainTestScenarioId = null;
  let mainTestScenarioName = `Основной Тестовый Сценарий ${Date.now()}`;

  // --- ИЗМЕНЕНИЕ: ИСПОЛЬЗУЕМ let ВМЕСТО const ---
  let scenariosToCleanup = []; // Массив для ID сценариев, созданных во время тестов
  // --- КОНЕЦ ИЗМЕНЕНИЯ ---

  // --- before и after хуки остаются без изменений ---
  before(async function() {
      this.timeout(20000); // Таймаут для before
      console.log('[Setup scenarios.test.js] Создание основного тестового сценария...');
      if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для setup");
      const mainScenarioData = {
          name: mainTestScenarioName,
          description: "Основной сценарий для тестов CRUD и активации",
          is_active: false,
          trigger_conditions: baseTriggerConditions,
          action_sequence: baseActionSequence
      };
      try {
          const res = await axios.post(`${API_URL}/scenarios`, mainScenarioData, getHeaders(ADMIN_KEY));
          expect(res.status).to.equal(201);
          mainTestScenarioId = res.data.id;
          scenariosToCleanup.push(mainTestScenarioId);
          console.log(`  - Основной сценарий создан: ID=${mainTestScenarioId}, Name=${mainTestScenarioName}`);
      } catch (error) {
          console.error("КРИТИЧЕСКАЯ ОШИБКА в before hook:", error.response?.status, error.response?.data || error.message);
          throw new Error("Не удалось создать основной тестовый сценарий.");
      }
  });

  after(async function() {
    this.timeout(30000); // Таймаут для очистки
    console.log('[Cleanup scenarios.test.js] Удаление тестовых сценариев...');
    if (scenariosToCleanup.length > 0) {
      await Promise.all(scenariosToCleanup.map(async (id) => {
        try {
           if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для очистки");
           await axios.delete(`${API_URL}/scenarios/${id}`, getHeaders(ADMIN_KEY));
           console.log(`  - Сценарий ${id} удален.`);
        } catch (error) {
          if (!error.response || error.response.status !== 404) {
            console.warn(`  - Ошибка удаления сценария ${id}:`, error.response?.status, error.response?.data?.message || error.message);
          }
        }
      }));
    }
    console.log('[Cleanup scenarios.test.js] Очистка завершена.');
  });

  // --- Тесты CRUD (остаются без изменений) ---
  describe('POST /scenarios', () => {
    it('should create a new scenario with admin key', async () => {
      if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для теста POST /scenarios");
      const scenarioData = {
          name: `Доп. Сценарий CREATE ${Date.now()}`, // Уникальное имя
          description: "Тест создания",
          is_active: false,
          trigger_conditions: { type: "interval", interval_minutes: 1 },
          action_sequence: [{ type: "delay", duration_seconds: 1 }]
      };
      const res = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(201);
      expect(res.data).to.be.an('object');
      expect(res.data).to.have.property('id').that.is.a('string');
      expect(res.data.name).to.equal(scenarioData.name);
      scenariosToCleanup.push(res.data.id); // Добавляем в список на удаление
    });

    it('should create a new scenario with management key', async () => {
       if (!MANAGEMENT_KEY) throw new Error("MANAGEMENT_KEY не определен для теста POST /scenarios");
       const scenarioData = {
           name: `Доп. Сценарий CREATE MGMT ${Date.now()}`, // Уникальное имя
           description: "Тест создания MGMT",
           is_active: false,
           trigger_conditions: { type: "interval", interval_minutes: 2 },
           action_sequence: [{ type: "delay", duration_seconds: 2 }]
       };
       const res = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(MANAGEMENT_KEY));
       expect(res.status).to.equal(201);
       expect(res.data).to.have.property('id').that.is.a('string');
       scenariosToCleanup.push(res.data.id);
    });

    it('should return 403 when creating with read_only key', async () => {
       if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста POST /scenarios");
       const scenarioData = { name: `Сценарий CREATE RO ${Date.now()}`, trigger_conditions:{type: "interval", interval_minutes: 1}, action_sequence:[{type: "delay", duration_seconds: 1}] };
       try {
          await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(READ_ONLY_KEY));
          throw new Error('Request should have failed with 403');
       } catch (error) {
          expect(error.response.status).to.equal(403);
       }
    });

    it('should return 400 for invalid trigger_conditions structure', async () => {
      if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для теста POST /scenarios (invalid trigger)");
      const invalidData = { name: "Невалидный триггер", trigger_conditions: { operator: "AND" }, action_sequence: baseActionSequence }; // Отсутствует conditions
       try {
          await axios.post(`${API_URL}/scenarios`, invalidData, getHeaders(ADMIN_KEY));
          throw new Error('Request should have failed with 400');
       } catch (error) {
          expect(error.response.status).to.equal(400);
          expect(error.response.data).to.have.property('errors');
       }
    });

    it('should return 400 for invalid action_sequence structure (empty array)', async () => {
       if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для теста POST /scenarios (invalid action)");
       const invalidData = { name: "Невалидные действия", trigger_conditions: baseTriggerConditions, action_sequence: [] };
       try {
          await axios.post(`${API_URL}/scenarios`, invalidData, getHeaders(ADMIN_KEY));
          throw new Error('Request should have failed with 400');
       } catch (error) {
          expect(error.response.status).to.equal(400);
          expect(error.response.data).to.have.property('errors');
       }
    });

     it('should return 400 for invalid action_sequence structure (missing type)', async () => {
        if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для теста POST /scenarios (invalid action type)");
        const invalidData = { name: "Невалидные действия 2", trigger_conditions: baseTriggerConditions, action_sequence: [{ device_id: testDeviceIdLamp }] };
        try {
           await axios.post(`${API_URL}/scenarios`, invalidData, getHeaders(ADMIN_KEY));
           throw new Error('Request should have failed with 400');
        } catch (error) {
           expect(error.response.status).to.equal(400);
           expect(error.response.data).to.have.property('message').that.includes('Ошибка валидации');
           expect(error.response.data).to.have.property('errors');
        }
     });
  });

  describe('GET /scenarios', () => {
    it('should get a list of scenarios with admin key', async () => {
       if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для теста GET /scenarios");
       if (!mainTestScenarioId) this.skip();
       const res = await axios.get(`${API_URL}/scenarios?limit=5`, getHeaders(ADMIN_KEY));
       expect(res.status).to.equal(200);
       expect(res.data).to.be.an('object');
       expect(res.data).to.have.property('scenarios').that.is.an('array');
       expect(res.data.scenarios.length).to.be.greaterThan(0);
       const found = res.data.scenarios.some(s => s.id === mainTestScenarioId);
       expect(found, `Основной сценарий ${mainTestScenarioId} не найден в списке`).to.be.true;
    });

    it('should get a list of scenarios with read_only key', async () => {
       if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста GET /scenarios");
        const res = await axios.get(`${API_URL}/scenarios`, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(200);
        expect(res.data).to.have.property('scenarios').that.is.an('array');
    });
  });

  describe('GET /scenarios/:id', () => {
    it('should get a specific scenario by ID with management key', async () => {
      if (!MANAGEMENT_KEY) throw new Error("MANAGEMENT_KEY не определен для теста GET /scenarios/:id");
      if (!mainTestScenarioId) this.skip();
      const res = await axios.get(`${API_URL}/scenarios/${mainTestScenarioId}`, getHeaders(MANAGEMENT_KEY));
      expect(res.status).to.equal(200);
      expect(res.data).to.be.an('object');
      expect(res.data.id).to.equal(mainTestScenarioId);
      expect(res.data.name).to.equal(mainTestScenarioName);
    });

    it('should return 404 for non-existent scenario ID', async () => {
      if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для теста GET /scenarios/:id (404)");
      const fakeId = uuidv4();
      try {
        await axios.get(`${API_URL}/scenarios/${fakeId}`, getHeaders(ADMIN_KEY));
        throw new Error('Request should have failed with 404');
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data.message).to.equal('Сценарий не найден.');
      }
    });

    it('should return 400 for invalid scenario ID format', async () => {
      if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для теста GET /scenarios/:id (400)");
      try {
        await axios.get(`${API_URL}/scenarios/invalid-uuid-format`, getHeaders(ADMIN_KEY));
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
      }
    });
  });

  describe('PUT /scenarios/:id', () => {
    it('should fully update a scenario with admin key', async () => {
      if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для теста PUT /scenarios/:id");
      if (!mainTestScenarioId) this.skip();
      const updatedData = {
        name: `Обновленный сценарий PUT ${Date.now()}`,
        description: "Новое описание PUT",
        is_active: true,
        trigger_conditions: { type: "interval", interval_minutes: 5 },
        action_sequence: [{ type: "delay", duration_seconds: 5 }]
      };
      const res = await axios.put(`${API_URL}/scenarios/${mainTestScenarioId}`, updatedData, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(200);
      expect(res.data.name).to.equal(updatedData.name);
      expect(res.data.description).to.equal(updatedData.description);
      expect(res.data.is_active).to.be.true;
      expect(res.data.trigger_conditions.type).to.equal("interval");
      expect(res.data.action_sequence[0].type).to.equal("delay");
      expect(res.data.execution_status).to.equal('idle');
      mainTestScenarioName = updatedData.name;
    });

     it('should return 403 when updating with read_only key', async () => {
       if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста PUT /scenarios/:id");
       if (!mainTestScenarioId) this.skip();
        const updatedData = { name: "Не должно обновиться", trigger_conditions: {type: "interval", interval_minutes: 1}, action_sequence: [{type: "delay", duration_seconds: 1}] };
        try {
          await axios.put(`${API_URL}/scenarios/${mainTestScenarioId}`, updatedData, getHeaders(READ_ONLY_KEY));
          throw new Error('Request should have failed with 403');
        } catch (error) {
          expect(error.response.status).to.equal(403);
        }
     });
  });

  describe('PATCH /scenarios/:id', () => {
    it('should partially update a scenario (name and is_active) with management key', async () => {
      if (!MANAGEMENT_KEY) throw new Error("MANAGEMENT_KEY не определен для теста PATCH /scenarios/:id");
      if (!mainTestScenarioId) this.skip();
      const updates = {
        name: `Патч ${Date.now()}`,
        is_active: false
      };
      const res = await axios.patch(`${API_URL}/scenarios/${mainTestScenarioId}`, updates, getHeaders(MANAGEMENT_KEY));
      expect(res.status).to.equal(200);
      expect(res.data.name).to.equal(updates.name);
      expect(res.data.is_active).to.be.false;
      expect(res.data.execution_status).to.equal('idle');
      expect(res.data.description).to.equal("Новое описание PUT");
      mainTestScenarioName = updates.name;
    });

     it('should ignore forbidden fields in PATCH', async () => {
       if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для теста PATCH /scenarios/:id (forbidden)");
       if (!mainTestScenarioId) this.skip();
        const updates = {
          execution_status: 'running',
          last_executed_at: new Date().toISOString(),
          description: "Патч с запрещенными полями"
        };
        const res = await axios.patch(`${API_URL}/scenarios/${mainTestScenarioId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.execution_status).to.equal('idle');
        expect(res.data.last_executed_at).to.not.equal(updates.last_executed_at);
        expect(res.data.description).to.equal(updates.description);
     });
  });

  describe('PATCH /scenarios/:id/activate & /deactivate', () => {
    it('should activate a scenario', async () => {
      if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для теста activate");
      if (!mainTestScenarioId) this.skip();
      await axios.patch(`${API_URL}/scenarios/${mainTestScenarioId}/deactivate`, {}, getHeaders(ADMIN_KEY));
      const res = await axios.patch(`${API_URL}/scenarios/${mainTestScenarioId}/activate`, {}, getHeaders(ADMIN_KEY));
      expect(res.status).to.equal(200);
      expect(res.data.scenario.is_active).to.be.true;
      expect(res.data.scenario.execution_status).to.equal('idle');
    });

    it('should deactivate a scenario', async () => {
      if (!MANAGEMENT_KEY) throw new Error("MANAGEMENT_KEY не определен для теста deactivate");
      if (!mainTestScenarioId) this.skip();
      await axios.patch(`${API_URL}/scenarios/${mainTestScenarioId}/activate`, {}, getHeaders(ADMIN_KEY));
      const res = await axios.patch(`${API_URL}/scenarios/${mainTestScenarioId}/deactivate`, {}, getHeaders(MANAGEMENT_KEY));
      expect(res.status).to.equal(200);
      expect(res.data.scenario.is_active).to.be.false;
      expect(res.data.scenario.execution_status).to.equal('idle');
    });

    it('should return 403 for read_only key on activate/deactivate', async () => {
       if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста activate/deactivate");
       if (!mainTestScenarioId) this.skip();
       try {
          await axios.patch(`${API_URL}/scenarios/${mainTestScenarioId}/activate`, {}, getHeaders(READ_ONLY_KEY));
          throw new Error('Activate should have failed with 403');
       } catch (error) {
          expect(error.response.status).to.equal(403);
       }
       try {
          await axios.patch(`${API_URL}/scenarios/${mainTestScenarioId}/deactivate`, {}, getHeaders(READ_ONLY_KEY));
          throw new Error('Deactivate should have failed with 403');
       } catch (error) {
          expect(error.response.status).to.equal(403);
       }
    });
  });

  describe('DELETE /scenarios/:id', () => {
    it('should delete a scenario with management key', async () => {
      if (!MANAGEMENT_KEY) throw new Error("MANAGEMENT_KEY не определен для теста DELETE /scenarios/:id");
      const scenarioData = { name: `Удалить ${Date.now()}`, trigger_conditions: {type: 'interval', interval_minutes: 1}, action_sequence: [{type: 'delay', duration_seconds:1}] };
      let tempScenarioId;
      try {
         if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для создания временного сценария");
         const createRes = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(ADMIN_KEY));
         tempScenarioId = createRes.data.id;
         scenariosToCleanup.push(tempScenarioId);
      } catch(e) {
         console.error("Не удалось создать временный сценарий для DELETE теста", e.response?.data || e.message);
         this.skip();
      }
       if (!tempScenarioId) this.skip();

      const res = await axios.delete(`${API_URL}/scenarios/${tempScenarioId}`, getHeaders(MANAGEMENT_KEY));
      expect(res.status).to.equal(200);
      expect(res.data.message).to.equal('Сценарий успешно удален.');

      // --- ИЗМЕНЕНИЕ: Корректное обновление scenariosToCleanup ---
      scenariosToCleanup = scenariosToCleanup.filter(id => id !== tempScenarioId);
      // ---

      try {
        if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для проверки удаления");
        await axios.get(`${API_URL}/scenarios/${tempScenarioId}`, getHeaders(ADMIN_KEY));
        throw new Error('Request should have failed with 404 after delete');
      } catch (error) {
        expect(error.response.status).to.equal(404);
      }
    });

     it('should return 403 when deleting with read_only key', async () => {
        if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста DELETE /scenarios/:id");
        if (!mainTestScenarioId) this.skip();
        try {
          await axios.delete(`${API_URL}/scenarios/${mainTestScenarioId}`, getHeaders(READ_ONLY_KEY));
          throw new Error('Request should have failed with 403');
        } catch (error) {
          expect(error.response.status).to.equal(403);
        }
     });
  });

});