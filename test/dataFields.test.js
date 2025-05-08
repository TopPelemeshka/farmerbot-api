// test/dataFields.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей ---
function getApiKeysFromEnv() {
    const apiKeysEnv = process.env.API_KEYS;
    const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
    if (!apiKeysEnv) {
        console.warn('WARN [dataFields.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
        return defaultKeys;
    }
    const keys = { ...defaultKeys };
    const pairs = apiKeysEnv.split(',');
    pairs.forEach(pair => {
        const [key, role] = pair.split(':').map(s => s.trim());
        if (key && role && ['admin', 'management', 'read_only'].includes(role)) {
            keys[role] = key;
        }
    });
    console.log(`[dataFields.test.js] Используемые ключи - Admin: ${keys.admin?.substring(0, 4)}..., ReadOnly: ${keys.read_only?.substring(0, 4)}...`);
    return keys;
}
const { admin: ADMIN_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();
// ---

function getHeaders(apiKey) {
    return {
        headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
        validateStatus: () => true // Accept all statuses
    };
}

describe('Device Data Fields API (GET /devices/:id/data-fields)', function() {
    this.timeout(25000);
    let testSensorBasicId = null;
    let testSensorGpioId = null;
    let testLampId = null;
    const devicesToCleanup = [];

    before(async function() {
        this.timeout(30000); // Timeout for setup
        console.log('[DataFields Test Setup] Creating test devices...');
        if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для setup");

        const devicesToCreate = [
            { data: { type: 'sensor', name: `DataFields Sensor Basic ${Date.now()}`, location: 'DF Test', module: 'test_sensor_basic', interface_type: 'USB' }, idVar: 'testSensorBasicId' },
            { data: { type: 'sensor', name: `DataFields Sensor GPIO ${Date.now()}`, location: 'DF Test', module: 'test_gpio_window_sensor', interface_type: 'GPIO', interface_config: { gpio_pin: 21 } }, idVar: 'testSensorGpioId' },
            { data: { type: 'lamp', name: `DataFields Lamp ${Date.now()}`, location: 'DF Test', module: 'test_lamp_basic', interface_type: 'USB', performance: 100 }, idVar: 'testLampId' }
        ];

        for (const { data, idVar } of devicesToCreate) {
            try {
                const res = await axios.post(`${API_URL}/devices`, data, getHeaders(ADMIN_KEY));
                expect(res.status, `Failed to create device ${data.name}`).to.equal(201);
                const deviceId = res.data.id;
                // Dynamically assign ID to the correct variable in the outer scope
                eval(`${idVar} = '${deviceId}'`); // Use eval carefully or find a better way if possible
                devicesToCleanup.push(deviceId);
                console.log(`  - Created ${data.type} (${data.module}): ${deviceId}`);
            } catch (error) {
                console.error(`CRITICAL ERROR during setup creating ${data.name}:`, error.response?.data || error.message);
                throw error; // Stop setup if a device fails
            }
        }
         console.log('[DataFields Test Setup] Setup complete.');
    });

    after(async function() {
        this.timeout(20000); // Timeout for cleanup
        console.log('[DataFields Test Cleanup] Deleting test devices...');
        if (devicesToCleanup.length > 0) {
            await Promise.all(devicesToCleanup.map(async (id) => {
                try {
                    if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для очистки");
                    await axios.delete(`${API_URL}/devices/${id}`, getHeaders(ADMIN_KEY));
                    console.log(`  - Deleted device ${id}`);
                } catch (error) {
                    if (!error.response || error.response.status !== 404) {
                        console.warn(`  - Error deleting device ${id}:`, error.response?.status, error.response?.data?.message || error.message);
                    }
                }
            }));
        }
        console.log('[DataFields Test Cleanup] Cleanup complete.');
    });

    it('should return data fields for test_sensor_basic', async () => {
        expect(testSensorBasicId, "Test sensor ID is not set").to.be.a('string');
        if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста");
        const res = await axios.get(`${API_URL}/devices/${testSensorBasicId}/data-fields`, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(200);
        expect(res.data).to.be.an('array');
        const fieldNames = res.data.map(f => f.name);
        expect(fieldNames).to.include.members(['temperature', 'humidity', 'co2', 'is_available', 'status']);
        const tempField = res.data.find(f => f.name === 'temperature');
        expect(tempField.description).to.equal('Температура воздуха');
        expect(tempField.type).to.equal('number');
        expect(tempField.unit).to.equal('°C');
    });

    it('should return data fields for test_gpio_window_sensor', async () => {
        expect(testSensorGpioId, "Test GPIO sensor ID is not set").to.be.a('string');
        if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста");
        const res = await axios.get(`${API_URL}/devices/${testSensorGpioId}/data-fields`, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(200);
        expect(res.data).to.be.an('array');
        const fieldNames = res.data.map(f => f.name);
        expect(fieldNames).to.include.members(['is_open', 'is_available', 'pin_state', 'current_state']);
        const openField = res.data.find(f => f.name === 'is_open');
        expect(openField.description).to.equal('Состояние окна (Открыто/Закрыто)');
        expect(openField.type).to.equal('boolean');
        expect(openField).to.not.have.property('unit');
    });

     it('should return data fields for test_lamp_basic', async () => {
        expect(testLampId, "Test lamp ID is not set").to.be.a('string');
        if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста");
        const res = await axios.get(`${API_URL}/devices/${testLampId}/data-fields`, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(200);
        expect(res.data).to.be.an('array');
        const fieldNames = res.data.map(f => f.name);
        expect(fieldNames).to.include.members(['is_active', 'power', 'status']);
        const powerField = res.data.find(f => f.name === 'power');
        expect(powerField.description).to.equal('Текущая мощность лампы');
        expect(powerField.type).to.equal('number');
        expect(powerField.unit).to.equal('%');
    });

    it('should return 404 for non-existent device ID', async () => {
        if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста");
        const fakeId = uuidv4();
        const res = await axios.get(`${API_URL}/devices/${fakeId}/data-fields`, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(404);
        expect(res.data.message).to.equal('Устройство не найдено.');
    });

    it('should return 400 for invalid device ID format', async () => {
        if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста");
        const res = await axios.get(`${API_URL}/devices/invalid-uuid/data-fields`, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(400);
        expect(res.data).to.have.property('errors').that.is.an('array');
    });

    it('should return data fields for test_manipulator_basic', async () => {
        // Создадим манипулятор внутри этого теста для изоляции
        // (хотя он мог быть создан в before, лучше создать здесь для ясности теста)
        let manipulatorId = null;
        try {
            if (!ADMIN_KEY) throw new Error("ADMIN_KEY не определен для создания манипулятора");
            const maniData = { type: 'manipulator', name: `DataFields Manipulator Test ${Date.now()}`, location: 'DF Manipulator', module: 'test_manipulator_basic', interface_type: 'USB' };
            const createRes = await axios.post(`${API_URL}/devices`, maniData, getHeaders(ADMIN_KEY));
            expect(createRes.status, `Failed to create manipulator for test`).to.equal(201);
            manipulatorId = createRes.data.id;
            devicesToCleanup.push(manipulatorId); // Добавляем в список для общей очистки

            if (!READ_ONLY_KEY) throw new Error("READ_ONLY_KEY не определен для теста");
            const res = await axios.get(`${API_URL}/devices/${manipulatorId}/data-fields`, getHeaders(READ_ONLY_KEY));

            expect(res.status).to.equal(200);
            expect(res.data).to.be.an('array');

            // Проверяем наличие и корректность полей для манипулятора
            const fieldNames = res.data.map(f => f.name);
            const expectedFields = [
                'is_busy',
                'current_position.x',
                'current_position.y',
                'current_position.z',
                'status'
            ];
            // Используем expect().to.have.members() для проверки наличия всех ожидаемых полей,
            // независимо от порядка и наличия других полей (хотя их быть не должно).
            expect(fieldNames).to.have.members(expectedFields, `Ожидались поля: ${expectedFields.join(', ')}, получено: ${fieldNames.join(', ')}`);
            // Проверяем точное количество полей
            expect(res.data.length).to.equal(expectedFields.length, "Количество полей не совпадает с ожидаемым");

            // Проверяем детали одного из полей
            const busyField = res.data.find(f => f.name === 'is_busy');
            expect(busyField, "Поле 'is_busy' не найдено").to.exist;
            expect(busyField.description).to.equal('Занят ли манипулятор движением');
            expect(busyField.type).to.equal('boolean');

            const posXField = res.data.find(f => f.name === 'current_position.x');
            expect(posXField, "Поле 'current_position.x' не найдено").to.exist;
            expect(posXField.description).to.equal('Текущая координата X');
            expect(posXField.type).to.equal('number');
            expect(posXField).to.not.have.property('unit'); // У координат нет единиц в этом примере

        } finally {
            // Очистка устройства не требуется здесь, так как оно добавлено в devicesToCleanup
            // и будет удалено в общем `after` хуке.
        }
    });
});