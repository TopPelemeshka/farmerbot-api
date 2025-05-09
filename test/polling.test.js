// test/polling.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');
const { Device } = require('../src/models'); // Для проверки в БД

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей ---
function getApiKeysFromEnv() { /* ... (скопировать из других тестов) ... */
    const apiKeysEnv = process.env.API_KEYS;
    const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
    if (!apiKeysEnv) { console.warn('WARN [polling.test.js]: API_KEYS не найдены в .env.'); return defaultKeys; }
    const keys = { ...defaultKeys };
    apiKeysEnv.split(',').forEach(pair => {
        const [key, role] = pair.split(':').map(s => s.trim());
        if (key && role && ['admin', 'management', 'read_only'].includes(role)) keys[role] = key;
    });
    console.log(`[polling.test.js] Admin: ${keys.admin?.substring(0, 4)}...`);
    return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY } = getApiKeysFromEnv();
// ---

function getHeaders(apiKey) { /* ... (скопировать из других тестов) ... */
    return {
        headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
        validateStatus: () => true
    };
}

describe('Device Polling Interval API', function() {
    this.timeout(20000);
    let testDeviceId = null;
    const deviceName = `Polling Test Device ${Date.now()}`;

    before(async function() {
        this.timeout(15000);
        if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для setup");
        const deviceData = {
            type: 'lamp', name: deviceName, location: 'Polling Test',
            module: 'test_lamp_basic', interface_type: 'USB', performance: 100
            // Интервалы не задаем при создании
        };
        try {
            const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(201);
            testDeviceId = res.data.id;
            console.log(`[Polling Test Setup] Создано устройство: ${testDeviceId}`);
        } catch (error) {
             console.error("CRITICAL ERROR during setup:", error.response?.data || error.message);
             throw error;
        }
    });

    after(async function() {
        this.timeout(10000);
        if (testDeviceId && ADMIN_KEY) {
            try { await axios.delete(`${API_URL}/devices/${testDeviceId}`, getHeaders(ADMIN_KEY)); } catch (e) {}
            console.log(`[Polling Test Cleanup] Устройство ${testDeviceId} удалено.`);
        }
    });

    it('should have null polling intervals initially', async () => {
        if (!testDeviceId || !ADMIN_KEY) this.skip();
        const res = await axios.get(`${API_URL}/devices/${testDeviceId}`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.status_poll_interval_minutes).to.be.null;
        expect(res.data.data_poll_interval_minutes).to.be.null;
    });

    it('should PATCH and set status_poll_interval_minutes', async () => {
        if (!testDeviceId || !MANAGEMENT_KEY) this.skip();
        const interval = 45;
        const res = await axios.patch(`${API_URL}/devices/${testDeviceId}`, { status_poll_interval_minutes: interval }, getHeaders(MANAGEMENT_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.status_poll_interval_minutes).to.equal(interval);
        expect(res.data.data_poll_interval_minutes).to.be.null; // Другой интервал не должен измениться

        // Проверяем в БД
        const deviceInDb = await Device.findByPk(testDeviceId);
        expect(deviceInDb.status_poll_interval_minutes).to.equal(interval);
    });

    it('should PATCH and set data_poll_interval_minutes (even for non-sensor, model allows it)', async () => {
        // Хотя data_poll используется только для сенсоров, API позволяет его установить
        if (!testDeviceId || !ADMIN_KEY) this.skip();
        const interval = 15;
        const res = await axios.patch(`${API_URL}/devices/${testDeviceId}`, { data_poll_interval_minutes: interval }, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.data_poll_interval_minutes).to.equal(interval);
        expect(res.data.status_poll_interval_minutes).to.equal(45); // Предыдущее значение сохранилось

        const deviceInDb = await Device.findByPk(testDeviceId);
        expect(deviceInDb.data_poll_interval_minutes).to.equal(interval);
    });

    it('should PATCH and set both intervals to null', async () => {
        if (!testDeviceId || !ADMIN_KEY) this.skip();
        const updates = { status_poll_interval_minutes: null, data_poll_interval_minutes: null };
        const res = await axios.patch(`${API_URL}/devices/${testDeviceId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.status_poll_interval_minutes).to.be.null;
        expect(res.data.data_poll_interval_minutes).to.be.null;

        const deviceInDb = await Device.findByPk(testDeviceId);
        expect(deviceInDb.status_poll_interval_minutes).to.be.null;
        expect(deviceInDb.data_poll_interval_minutes).to.be.null;
    });

    it('should return 400 for invalid interval value during PATCH', async () => {
         if (!testDeviceId || !ADMIN_KEY) this.skip();
         const updates = { status_poll_interval_minutes: 0 }; // Невалидное значение (min: 1)
         const res = await axios.patch(`${API_URL}/devices/${testDeviceId}`, updates, getHeaders(ADMIN_KEY));
         expect(res.status).to.equal(400);
         expect(res.data.errors[0].msg).to.include('Интервал опроса статуса должен быть целым числом >= 1.');
    });

    it('should accept intervals during POST', async () => {
        let tempDeviceId = null;
        try {
            if (!ADMIN_KEY) throw new Error("ADMIN_KEY not defined for POST test");
            const deviceData = {
                type: 'sensor', name: `Polling POST Test ${Date.now()}`, location: 'POST Loc',
                module: 'test_sensor_basic', interface_type: 'USB',
                status_poll_interval_minutes: 120,
                data_poll_interval_minutes: 10
            };
            const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(201);
            tempDeviceId = res.data.id;
            expect(res.data.status_poll_interval_minutes).to.equal(120);
            expect(res.data.data_poll_interval_minutes).to.equal(10);
        } finally {
            if (tempDeviceId && ADMIN_KEY) {
                await axios.delete(`${API_URL}/devices/${tempDeviceId}`, getHeaders(ADMIN_KEY));
            }
        }
    });
});