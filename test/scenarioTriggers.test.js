// test/scenarioTriggers.test_selected.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');
const { Scenario, OperationHistory, Device } = require('../src/models');
const configLoader = require('../src/utils/configLoader');
const { sequelize } = require('../src/config/db');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей ---
function getApiKeysFromEnv() {
    const apiKeysEnv = process.env.API_KEYS;
    const defaultKeys = { admin: 'cucumber', management: 'sunflower' };
    if (!apiKeysEnv) { console.warn('WARN [scenarioTriggers.test.js]: API_KEYS не найдены в .env.'); return defaultKeys; }
    const keys = { ...defaultKeys };
    apiKeysEnv.split(',').forEach(pair => {
        const [key, role] = pair.split(':').map(s => s.trim());
        if (key && role && ['admin', 'management'].includes(role)) keys[role] = key;
    });
    console.log(`[scenarioTriggers.test.js] Admin: ${keys.admin?.substring(0, 4)}... Management: ${keys.management?.substring(0, 4)}...`);
    return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY } = getApiKeysFromEnv();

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
       timeout: 15000
    };
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('Scenario Trigger Enhancements (New Test)', function() {
    this.timeout(70000);
    let testSensorId = null;
    const devicesToCleanup = [];
    let scenariosToCleanup = [];
    const engineConfig = configLoader.loadConfig('engine');
    const ENGINE_CYCLE_TIME = (engineConfig.engineIntervalMs || 10000);
    const WAIT_FOR_ENGINE_PROCESSING = ENGINE_CYCLE_TIME * 2 + 5000;
    
    // --- ВЫНОСИМ КОНСТАНТУ НА УРОВЕНЬ ВЫШЕ ---
    const SCENARIO_DELAY_DURATION_SECONDS_ADVANCED = Math.ceil(WAIT_FOR_ENGINE_PROCESSING / 1000) + 10; // Дольше для тестов сравнения

    before(async function() {
        this.timeout(40000);
        if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для setup");

        const deviceData = { type: 'sensor', name: `Trigger Test Sensor DB ${Date.now()}`, location: 'Trigger Test DB', module: 'test_sensor_basic', interface_type: 'USB' };
        try {
            const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(201);
            testSensorId = res.data.id;
            devicesToCleanup.push(testSensorId);

            await axios.patch(`${API_URL}/devices/${testSensorId}/activate`, {}, getHeaders(ADMIN_KEY));
            const pollingUpdateData = {
                data_poll_interval_minutes: 99999,
                status_poll_interval_minutes: 99998
            };
            await axios.patch(`${API_URL}/devices/${testSensorId}`, pollingUpdateData, getHeaders(ADMIN_KEY));
            console.log(`[Trigger Test Setup DB] Создан, активирован и настроен сенсор: ${testSensorId}`);
        } catch (error) { console.error("CRITICAL ERROR during setup:", error.response?.data || error.message); throw error; }
    });

    after(async function() {
        this.timeout(35000);
        console.log('[Trigger Test Cleanup DB] Cleaning up...');
        if (scenariosToCleanup.length > 0 && ADMIN_KEY) {
            await Promise.all(scenariosToCleanup.map(id => axios.delete(`${API_URL}/scenarios/${id}`, getHeaders(ADMIN_KEY)).catch(e => {})));
        }
        if (devicesToCleanup.length > 0 && ADMIN_KEY) {
            await Promise.all(devicesToCleanup.map(id => axios.delete(`${API_URL}/devices/${id}`, getHeaders(ADMIN_KEY)).catch(e => {})));
        }
        console.log('[Trigger Test Cleanup DB] Done.');
    });

    describe('Data Age Check (Direct DB Check)', () => {
        const maxAgeMinutes = engineConfig.maxDataAgeMinutes || 60;
        let testScenarioId_DataAge = null;
        
        const SCENARIO_DELAY_DURATION_SECONDS_DATA_AGE = Math.ceil(WAIT_FOR_ENGINE_PROCESSING / 1000) + 5;

        beforeEach(async function() {
            this.timeout(20000);
            if (!testSensorId || !ADMIN_KEY) this.skip();

            console.log(`[DataAge DB beforeEach] Очистка истории для сенсора ${testSensorId}...`);
            await OperationHistory.destroy({ where: { device_id: testSensorId } });
            console.log(`[DataAge DB beforeEach] История для сенсора ${testSensorId} очищена.`);

            const scenarioData = {
                name: `DataAge DB Test Scenario ${Date.now()}`,
                trigger_conditions: {
                    operator: "AND",
                    conditions: [
                        { type: 'device_data', device_id: testSensorId, data_field: 'temperature', operator: '>', value: 10 }
                    ]
                },
                action_sequence: [{ type: 'delay', duration_seconds: SCENARIO_DELAY_DURATION_SECONDS_DATA_AGE }], 
                is_active: false
            };
            try {
                const res = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(ADMIN_KEY));
                expect(res.status).to.equal(201);
                testScenarioId_DataAge = res.data.id;
                scenariosToCleanup.push(testScenarioId_DataAge);
                console.log(`[DataAge DB beforeEach] Создан сценарий ${testScenarioId_DataAge} с delay на ${SCENARIO_DELAY_DURATION_SECONDS_DATA_AGE} сек.`);
            } catch (error) {
                console.error(`[DataAge DB beforeEach] Исключение при создании сценария:`, error.response?.data || error.message);
                testScenarioId_DataAge = null;
                this.skip();
            }
        });

        afterEach(async function() {
            this.timeout(15000);
            if (testScenarioId_DataAge && ADMIN_KEY) {
                try {
                    await axios.patch(`${API_URL}/scenarios/${testScenarioId_DataAge}/deactivate`, {}, getHeaders(ADMIN_KEY));
                    await axios.delete(`${API_URL}/scenarios/${testScenarioId_DataAge}`, getHeaders(ADMIN_KEY));
                } catch(e) {}
                scenariosToCleanup = scenariosToCleanup.filter(id => id !== testScenarioId_DataAge);
                console.log(`[DataAge DB afterEach] Удален сценарий ${testScenarioId_DataAge}`);
                testScenarioId_DataAge = null;
            }
        });

        it('should set scenario to "failed" if trigger data is too old', async function() {
            this.timeout(WAIT_FOR_ENGINE_PROCESSING + 10000);
            if (!testScenarioId_DataAge || !testSensorId) this.skip();

            const oldTimestamp = new Date(Date.now() - (maxAgeMinutes + 5) * 60 * 1000);
            await OperationHistory.create({
                id: uuidv4(), device_id: testSensorId, operation_type: 'sensor', success: true,
                status_data: { temperature: 25 }, timestamp: oldTimestamp
            });
            console.log(`[DataAge DB Fail] Создана старая запись (${oldTimestamp.toISOString()}) для сенсора ${testSensorId}`);

            await axios.patch(`${API_URL}/scenarios/${testScenarioId_DataAge}/activate`, {}, getHeaders(ADMIN_KEY));
            console.log(`[DataAge DB Fail] Сценарий ${testScenarioId_DataAge} активирован. Ожидание ${WAIT_FOR_ENGINE_PROCESSING}ms...`);

            await delay(WAIT_FOR_ENGINE_PROCESSING);

            const scenarioFromDb = await Scenario.findByPk(testScenarioId_DataAge);
            expect(scenarioFromDb, "Сценарий не найден в БД после ожидания").to.exist;
            console.log(`[DataAge DB Fail] Статус сценария из БД: ${scenarioFromDb.execution_status}, Error: ${scenarioFromDb.error_message}`);
            expect(scenarioFromDb.execution_status).to.equal('failed');
            expect(scenarioFromDb.error_message).to.include(`Данные для устройства ${testSensorId} (temperature) устарели`);
            console.log(`[DataAge DB Fail] Сценарий ${testScenarioId_DataAge} успешно перешел в 'failed'.`);
        });

        it('should set scenario to "delayed" if trigger data is fresh', async function() {
            this.timeout(WAIT_FOR_ENGINE_PROCESSING + 10000);
            if (!testScenarioId_DataAge || !testSensorId) this.skip();

            const freshTimestamp = new Date(Date.now() - 5 * 60 * 1000);
            await OperationHistory.create({
                id: uuidv4(), device_id: testSensorId, operation_type: 'sensor', success: true,
                status_data: { temperature: 25 }, timestamp: freshTimestamp
            });
            console.log(`[DataAge DB Fresh] Создана свежая запись (${freshTimestamp.toISOString()}) для сенсора ${testSensorId}`);
            
            await axios.patch(`${API_URL}/scenarios/${testScenarioId_DataAge}/activate`, {}, getHeaders(ADMIN_KEY));
            console.log(`[DataAge DB Fresh] Сценарий ${testScenarioId_DataAge} активирован. Ожидание ${WAIT_FOR_ENGINE_PROCESSING}ms...`);

            await delay(WAIT_FOR_ENGINE_PROCESSING); 

            const scenarioFromDb = await Scenario.findByPk(testScenarioId_DataAge);
            expect(scenarioFromDb, "Сценарий не найден в БД после ожидания").to.exist;
            console.log(`[DataAge DB Fresh] Статус сценария из БД: ${scenarioFromDb.execution_status}, Error: ${scenarioFromDb.error_message}, last_triggered_at: ${scenarioFromDb.last_triggered_at?.toISOString()}, resume_at: ${scenarioFromDb.resume_at?.toISOString()}`);
            
            expect(scenarioFromDb.error_message, "Сообщение об ошибке должно быть null").to.be.null;
            expect(scenarioFromDb.execution_status).to.equal('delayed');
            expect(scenarioFromDb.resume_at).to.be.a('date');
            
            expect(scenarioFromDb.last_triggered_at, "last_triggered_at должно быть установлено для сработавшего сценария").to.be.a('date');
            const expectedResumeTimeMs = new Date(scenarioFromDb.last_triggered_at).getTime() + SCENARIO_DELAY_DURATION_SECONDS_DATA_AGE * 1000;
            const tolerance = ENGINE_CYCLE_TIME + 2000; 
            
            console.log(`[DataAge DB Fresh] Сравнение resume_at: Факт=${scenarioFromDb.resume_at.getTime()}, Ожидание=${expectedResumeTimeMs}, Допуск=${tolerance}`);
            expect(scenarioFromDb.resume_at.getTime()).to.be.closeTo(expectedResumeTimeMs, tolerance); 
            console.log(`[DataAge DB Fresh] Сценарий ${testScenarioId_DataAge} успешно перешел в 'delayed'.`);
        });
    });

    describe('Days of Week Check (API Check - should pass)', () => {
        // ... (без изменений) ...
        let testScenarioId_DaysOfWeek = null;

        beforeEach(async function() {
            this.timeout(15000);
            if (!ADMIN_KEY) this.skip();
            const scenarioData = {
                name: `DaysOfWeek Base Scenario ${Date.now()}`,
                trigger_conditions: { type: 'time', time_operator: 'at', time_value: '10:00' },
                action_sequence: [{ type: 'delay', duration_seconds: 1 }],
                is_active: false
            };
            const res = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(201);
            testScenarioId_DaysOfWeek = res.data.id;
            scenariosToCleanup.push(testScenarioId_DaysOfWeek);
        });

        afterEach(async function() {
            this.timeout(15000);
            if (testScenarioId_DaysOfWeek && ADMIN_KEY) {
                try {
                    await axios.delete(`${API_URL}/scenarios/${testScenarioId_DaysOfWeek}`, getHeaders(ADMIN_KEY));
                } catch(e) {}
                scenariosToCleanup = scenariosToCleanup.filter(id => id !== testScenarioId_DaysOfWeek);
                testScenarioId_DaysOfWeek = null;
            }
        });

        it('should create scenario with days_of_week (by updating base scenario)', async () => {
            if (!testScenarioId_DaysOfWeek || !ADMIN_KEY) this.skip();
            const updates = {
               trigger_conditions: { type: 'time', time_operator: 'at', time_value: '10:00', days_of_week: [1, 3, 5] }
            };
            const res = await axios.patch(`${API_URL}/scenarios/${testScenarioId_DaysOfWeek}`, updates, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(200);
            expect(res.data.trigger_conditions).to.have.property('days_of_week').that.is.an('array').deep.equal([1, 3, 5]);
        });

        it('should retrieve scenario with correct days_of_week', async () => {
            if (!testScenarioId_DaysOfWeek || !ADMIN_KEY) this.skip();
            await axios.patch(`${API_URL}/scenarios/${testScenarioId_DaysOfWeek}`, {
               trigger_conditions: { type: 'time', time_operator: 'at', time_value: '10:00', days_of_week: [1, 3, 5] }
            }, getHeaders(ADMIN_KEY));
            const res = await axios.get(`${API_URL}/scenarios/${testScenarioId_DaysOfWeek}`, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(200);
            expect(res.data.trigger_conditions).to.have.property('days_of_week').that.is.an('array').deep.equal([1, 3, 5]);
        });

        it('should allow removing days_of_week via PATCH by setting it to null', async () => {
           if (!testScenarioId_DaysOfWeek || !ADMIN_KEY) this.skip();
           await axios.patch(`${API_URL}/scenarios/${testScenarioId_DaysOfWeek}`, {
              trigger_conditions: { type: 'time', time_operator: 'at', time_value: '10:00', days_of_week: [4,5] }
           }, getHeaders(ADMIN_KEY));
           const updates = {
               trigger_conditions: { type: 'time', time_operator: 'at', time_value: '12:00', days_of_week: null }
           };
           const res = await axios.patch(`${API_URL}/scenarios/${testScenarioId_DaysOfWeek}`, updates, getHeaders(ADMIN_KEY));
           expect(res.status).to.equal(200);
           expect(res.data.trigger_conditions.days_of_week).to.be.null;
       });
    });
    
    // +++ НОВЫЙ БЛОК ТЕСТОВ: РАЗНООБРАЗНЫЕ ТРИГГЕРЫ И ДЕЙСТВИЯ +++
    describe('Advanced Triggers and Actions (Direct DB Check)', function() {
        this.timeout(WAIT_FOR_ENGINE_PROCESSING + 15000);

        let sensorForComparisonId = null;
        let actuatorForActionsId = null;
        let scenarioId = null; // Используем let, так как будет переназначаться в beforeEach/afterEach этого блока

        before(async function() {
            this.timeout(25000);
            const sensorData = { type: 'sensor', name: `Comparison Sensor ${Date.now()}`, location: 'Comparison Area', module: 'test_sensor_basic', interface_type: 'USB' };
            const sensorRes = await axios.post(`${API_URL}/devices`, sensorData, getHeaders(ADMIN_KEY));
            expect(sensorRes.status).to.equal(201);
            sensorForComparisonId = sensorRes.data.id;
            devicesToCleanup.push(sensorForComparisonId);
            await axios.patch(`${API_URL}/devices/${sensorForComparisonId}/activate`, {}, getHeaders(ADMIN_KEY));
            await axios.patch(`${API_URL}/devices/${sensorForComparisonId}`, { data_poll_interval_minutes: 99999, status_poll_interval_minutes: 99998 }, getHeaders(ADMIN_KEY));
            console.log(`[Advanced Triggers Setup] Создан сенсор для сравнений: ${sensorForComparisonId}`);

            const actuatorData = { type: 'lamp', name: `Action Lamp ${Date.now()}`, location: 'Action Area', module: 'test_lamp_basic', interface_type: 'USB', performance: 100 };
            const actuatorRes = await axios.post(`${API_URL}/devices`, actuatorData, getHeaders(ADMIN_KEY));
            expect(actuatorRes.status).to.equal(201);
            actuatorForActionsId = actuatorRes.data.id;
            devicesToCleanup.push(actuatorForActionsId);
            await axios.patch(`${API_URL}/devices/${actuatorForActionsId}/activate`, {}, getHeaders(ADMIN_KEY));
            console.log(`[Advanced Triggers Setup] Создана лампа для действий: ${actuatorForActionsId}`);
        });

        beforeEach(async function() {
            this.timeout(15000);
            if (sensorForComparisonId) {
                await OperationHistory.destroy({ where: { device_id: sensorForComparisonId } });
            }
            if (actuatorForActionsId) {
                 await OperationHistory.destroy({ where: { device_id: actuatorForActionsId } });
            }
            // scenarioId будет создаваться в каждом it и очищаться в afterEach
        });

        afterEach(async function() {
            this.timeout(15000);
            if (scenarioId) {
                try {
                    await axios.patch(`${API_URL}/scenarios/${scenarioId}/deactivate`, {}, getHeaders(ADMIN_KEY)).catch(e => {}); // Игнорируем ошибку если уже неактивен
                    await axios.delete(`${API_URL}/scenarios/${scenarioId}`, getHeaders(ADMIN_KEY)).catch(e => {}); // Игнорируем ошибку если уже удален
                } catch (e) {}
                // Удаляем из общего списка очистки, если он там был (хотя он добавляется при создании)
                const index = scenariosToCleanup.indexOf(scenarioId);
                if (index > -1) {
                    scenariosToCleanup.splice(index, 1);
                }
                console.log(`[Advanced Triggers afterEach] Удален сценарий ${scenarioId}`);
                scenarioId = null;
            }
        });

        const comparisonOperators = [
            { operator: '<', deviceValue: 5, triggerValue: 10, expectedToTrigger: true, description: "меньше (<)" },
            { operator: '<', deviceValue: 10, triggerValue: 10, expectedToTrigger: false, description: "меньше (<) - равно" },
            { operator: '>', deviceValue: 15, triggerValue: 10, expectedToTrigger: true, description: "больше (>)" },
            { operator: '>', deviceValue: 10, triggerValue: 10, expectedToTrigger: false, description: "больше (>) - равно" },
            { operator: '<=', deviceValue: 10, triggerValue: 10, expectedToTrigger: true, description: "меньше или равно (<=)" },
            { operator: '<=', deviceValue: 9, triggerValue: 10, expectedToTrigger: true, description: "меньше или равно (<=) - меньше" },
            { operator: '>=', deviceValue: 10, triggerValue: 10, expectedToTrigger: true, description: "больше или равно (>=)" },
            { operator: '>=', deviceValue: 11, triggerValue: 10, expectedToTrigger: true, description: "больше или равно (>=) - больше" },
            { operator: '==', deviceValue: 20, triggerValue: 20, expectedToTrigger: true, description: "равно (==) - число" },
            { operator: '!=', deviceValue: 20, triggerValue: 21, expectedToTrigger: true, description: "не равно (!=) - число" },
            { operator: '==', deviceValue: true, triggerValue: true, expectedToTrigger: true, description: "равно (==) - boolean true" },
            { operator: '==', deviceValue: "true", triggerValue: true, expectedToTrigger: true, description: "равно (==) - string 'true' to boolean true" },
            { operator: '==', deviceValue: false, triggerValue: false, expectedToTrigger: true, description: "равно (==) - boolean false" },
            { operator: '==', deviceValue: "false", triggerValue: false, expectedToTrigger: true, description: "равно (==) - string 'false' to boolean false" },
            { operator: '!=', deviceValue: true, triggerValue: false, expectedToTrigger: true, description: "не равно (!=) - boolean" },
            { operator: '==', deviceValue: "open", triggerValue: "open", expectedToTrigger: true, description: "равно (==) - строка" },
            { operator: '!=', deviceValue: "open", triggerValue: "closed", expectedToTrigger: true, description: "не равно (!=) - строка" },
        ];

        comparisonOperators.forEach(testCase => {
            it(`should correctly evaluate operator "${testCase.operator}" with data_field "custom_value" for ${testCase.description}`, async function() {
                if (!sensorForComparisonId) this.skip();
                const scenarioData = {
                    name: `Operator Test ${testCase.operator.replace(/[^a-zA-Z0-9]/g, '')} ${testCase.description.replace(/[^a-zA-Z0-9\s]/g, '').replace(/\s/g, '_')} ${Date.now()}`,
                    trigger_conditions: {
                        type: 'device_data', device_id: sensorForComparisonId, data_field: 'custom_value',
                        operator: testCase.operator, value: testCase.triggerValue
                    },
                    action_sequence: [{ type: 'delay', duration_seconds: SCENARIO_DELAY_DURATION_SECONDS_ADVANCED }], // Используем константу этого блока
                    is_active: false
                };
                const res = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(ADMIN_KEY));
                expect(res.status, `Failed to create scenario for ${testCase.description}`).to.equal(201);
                scenarioId = res.data.id; 
                // Не добавляем в scenariosToCleanup здесь, так как afterEach этого блока удалит scenarioId

                await OperationHistory.create({
                    id: uuidv4(), device_id: sensorForComparisonId, operation_type: 'sensor', success: true,
                    status_data: { custom_value: testCase.deviceValue }, timestamp: new Date()
                });

                await axios.patch(`${API_URL}/scenarios/${scenarioId}/activate`, {}, getHeaders(ADMIN_KEY));
                await delay(WAIT_FOR_ENGINE_PROCESSING);

                const scenarioFromDb = await Scenario.findByPk(scenarioId);
                expect(scenarioFromDb).to.exist;
                if (testCase.expectedToTrigger) {
                    expect(scenarioFromDb.execution_status).to.equal('delayed', `Ожидался delayed для ${testCase.operator} с ${testCase.deviceValue} и ${testCase.triggerValue}`);
                    expect(scenarioFromDb.error_message).to.be.null;
                } else {
                    expect(scenarioFromDb.execution_status).to.equal('idle', `Ожидался idle для ${testCase.operator} с ${testCase.deviceValue} и ${testCase.triggerValue}`);
                }
            });
        });

        it('should trigger with AND operator if both conditions are true', async function() {
            // ... (без изменений, но используем SCENARIO_DELAY_DURATION_SECONDS_ADVANCED) ...
            if (!sensorForComparisonId) this.skip();
            const scenarioData = {
                name: `Logic AND True ${Date.now()}`,
                trigger_conditions: {
                    operator: "AND",
                    conditions: [
                        { type: 'device_data', device_id: sensorForComparisonId, data_field: 'temperature', operator: '>', value: 20 },
                        { type: 'device_data', device_id: sensorForComparisonId, data_field: 'humidity', operator: '<', value: 60 }
                    ]
                },
                action_sequence: [{ type: 'delay', duration_seconds: SCENARIO_DELAY_DURATION_SECONDS_ADVANCED }],
                is_active: false
            };
            const res = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(ADMIN_KEY));
            scenarioId = res.data.id; 
            await OperationHistory.create({
                id: uuidv4(), device_id: sensorForComparisonId, operation_type: 'sensor', success: true,
                status_data: { temperature: 25, humidity: 50 }, timestamp: new Date()
            });
            await axios.patch(`${API_URL}/scenarios/${scenarioId}/activate`, {}, getHeaders(ADMIN_KEY));
            await delay(WAIT_FOR_ENGINE_PROCESSING);
            const scenarioFromDb = await Scenario.findByPk(scenarioId);
            expect(scenarioFromDb.execution_status).to.equal('delayed');
        });

        it('should NOT trigger with AND operator if one condition is false', async function() {
            // ... (без изменений, но используем SCENARIO_DELAY_DURATION_SECONDS_ADVANCED) ...
            if (!sensorForComparisonId) this.skip();
            const scenarioData = {
                name: `Logic AND False ${Date.now()}`,
                trigger_conditions: {
                    operator: "AND",
                    conditions: [
                        { type: 'device_data', device_id: sensorForComparisonId, data_field: 'temperature', operator: '>', value: 20 },
                        { type: 'device_data', device_id: sensorForComparisonId, data_field: 'humidity', operator: '<', value: 40 } 
                    ]
                },
                action_sequence: [{ type: 'delay', duration_seconds: SCENARIO_DELAY_DURATION_SECONDS_ADVANCED }],
                is_active: false
            };
            const res = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(ADMIN_KEY));
            scenarioId = res.data.id; 
            await OperationHistory.create({
                id: uuidv4(), device_id: sensorForComparisonId, operation_type: 'sensor', success: true,
                status_data: { temperature: 25, humidity: 50 }, timestamp: new Date()
            });
            await axios.patch(`${API_URL}/scenarios/${scenarioId}/activate`, {}, getHeaders(ADMIN_KEY));
            await delay(WAIT_FOR_ENGINE_PROCESSING);
            const scenarioFromDb = await Scenario.findByPk(scenarioId);
            expect(scenarioFromDb.execution_status).to.equal('idle');
        });

        it('should trigger with OR operator if one condition is true', async function() {
            // ... (без изменений, но используем SCENARIO_DELAY_DURATION_SECONDS_ADVANCED) ...
            if (!sensorForComparisonId) this.skip();
            const scenarioData = {
                name: `Logic OR True ${Date.now()}`,
                trigger_conditions: {
                    operator: "OR",
                    conditions: [
                        { type: 'device_data', device_id: sensorForComparisonId, data_field: 'temperature', operator: '<', value: 10 }, 
                        { type: 'device_data', device_id: sensorForComparisonId, data_field: 'humidity', operator: '<', value: 60 }  
                    ]
                },
                action_sequence: [{ type: 'delay', duration_seconds: SCENARIO_DELAY_DURATION_SECONDS_ADVANCED }],
                is_active: false
            };
            const res = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(ADMIN_KEY));
            scenarioId = res.data.id; 
            await OperationHistory.create({
                id: uuidv4(), device_id: sensorForComparisonId, operation_type: 'sensor', success: true,
                status_data: { temperature: 25, humidity: 50 }, timestamp: new Date()
            });
            await axios.patch(`${API_URL}/scenarios/${scenarioId}/activate`, {}, getHeaders(ADMIN_KEY));
            await delay(WAIT_FOR_ENGINE_PROCESSING);
            const scenarioFromDb = await Scenario.findByPk(scenarioId);
            expect(scenarioFromDb.execution_status).to.equal('delayed');
        });

        it('should execute multiple commands in action_sequence and end in "idle"', async function() {
            // ... (без изменений) ...
            if (!actuatorForActionsId) this.skip();
            const scenarioData = {
                name: `Multiple Actions ${Date.now()}`,
                trigger_conditions: { type: 'interval', interval_minutes: 1 }, 
                action_sequence: [
                    { type: "command", device_id: actuatorForActionsId, command_type: "turnOn", parameters: { power: 50 } },
                    { type: "delay", duration_seconds: 1 }, 
                    { type: "command", device_id: actuatorForActionsId, command_type: "turnOff" }
                ],
                is_active: false
            };
            const res = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(ADMIN_KEY));
            scenarioId = res.data.id; 
            const activationTime = new Date();
            await axios.patch(`${API_URL}/scenarios/${scenarioId}/activate`, {}, getHeaders(ADMIN_KEY));
            await delay(ENGINE_CYCLE_TIME * 2 + 2000); 
            const scenarioFromDb = await Scenario.findByPk(scenarioId);
            expect(scenarioFromDb.execution_status).to.equal('idle');
            expect(scenarioFromDb.last_triggered_at).to.be.a('date');
            expect(new Date(scenarioFromDb.last_triggered_at).getTime()).to.be.closeTo(activationTime.getTime(), ENGINE_CYCLE_TIME + 500); 
            expect(scenarioFromDb.last_executed_at).to.be.a('date');
            expect(new Date(scenarioFromDb.last_executed_at).getTime()).to.be.greaterThan(new Date(scenarioFromDb.last_triggered_at).getTime());
            expect(scenarioFromDb.error_message).to.be.null;
            const lampHistory = await OperationHistory.findAll({
                where: { device_id: actuatorForActionsId },
                order: [['timestamp', 'ASC']]
            });
            const scenarioCommands = lampHistory.filter(op => op.command_id && op.parameters);
            expect(scenarioCommands.length).to.be.gte(2);
        });

// --- ИСПРАВЛЕННЫЙ ТЕСТ НА ОШИБКУ КОМАНДЫ (ПРОВЕРЯЕТ ТЕКУЩЕЕ ПОВЕДЕНИЕ) ---
        // --- ИСПРАВЛЕННЫЙ ТЕСТ НА ОШИБКУ КОМАНДЫ (ПРОВЕРЯЕТ ТЕКУЩЕЕ ПОВЕДЕНИЕ) ---
        it('should complete scenario (idle) and log command error in history if module handler throws error', async function() {
            this.timeout(WAIT_FOR_ENGINE_PROCESSING + 10000);
            if (!actuatorForActionsId) this.skip();
            const scenarioData = {
                name: `Action Module Error Log Test ${Date.now()}`,
                trigger_conditions: { type: 'interval', interval_minutes: 1 },
                action_sequence: [
                    { type: "command", device_id: actuatorForActionsId, command_type: "turnOn", parameters: { power: "STRING_INSTEAD_OF_NUMBER" } }
                ],
                is_active: false
            };
            const resCreate = await axios.post(`${API_URL}/scenarios`, scenarioData, getHeaders(ADMIN_KEY));
            expect(resCreate.status).to.equal(201);
            scenarioId = resCreate.data.id;
            
            await axios.patch(`${API_URL}/scenarios/${scenarioId}/activate`, {}, getHeaders(ADMIN_KEY));
            
            await delay(WAIT_FOR_ENGINE_PROCESSING); 

            const scenarioFromDb = await Scenario.findByPk(scenarioId);
            expect(scenarioFromDb, "Сценарий не найден в БД").to.exist;
            expect(scenarioFromDb.execution_status).to.equal('idle'); 
            expect(scenarioFromDb.error_message, "Сообщение об ошибке сценария должно быть null").to.be.null;

            const lampHistory = await OperationHistory.findAll({
                where: { device_id: actuatorForActionsId },
                order: [['timestamp', 'DESC']],
            });
            
            // --- ИЗМЕНЕНИЕ В ПОИСКЕ ---
            // Мы знаем, что команда была turnOn и параметр power был "STRING_INSTEAD_OF_NUMBER"
            // В OperationHistory.parameters сохраняется command_type ИЗ ЗАПРОСА К /commands, 
            // а не из action_sequence напрямую, НО в данном случае это будет одно и то же,
            // так как scenarioEngine передает command_type из action_sequence в sendCommand.
            // Однако, в OperationHistory.parameters может не быть поля command_type, если оно не было явно передано
            // в sendCommand (но оно передается).
            // Более надежно искать по сохраненному command_id, если он есть.
            // Но для команды из сценария, command_id в OperationHistory может быть null,
            // если мы не пробрасываем ID команды, созданной для сценария.
            // Давайте найдем по параметрам, так как они точно сохраняются.
            const failedCommandHistory = lampHistory.find(
                op => op.operation_type === 'lamps' && // Убедимся, что это операция для лампы
                      op.parameters?.power === "STRING_INSTEAD_OF_NUMBER" && // Проверяем параметр, который вызвал ошибку
                      op.success === false // Ищем неуспешную операцию
            );
            // --- КОНЕЦ ИЗМЕНЕНИЯ В ПОИСКЕ ---

            expect(failedCommandHistory, "Запись об ошибочной команде (turnOn с неверным power) не найдена в истории").to.exist;
            if (failedCommandHistory) {
                expect(failedCommandHistory.success).to.be.false;
                expect(failedCommandHistory.status_data).to.have.property('error');
                expect(failedCommandHistory.status_data.error).to.include('Некорректное значение мощности');
                console.log(`[Action Error Test] Ошибка команды корректно записана в историю: ${failedCommandHistory.status_data.error}`);
            }
        });
        // --- КОНЕЦ ИЗМЕНЕННОГО ТЕСТА ---
    });

});