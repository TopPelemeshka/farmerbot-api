// test/retention.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { Op } = require('sequelize');
const { SensorData, OperationHistory, Command, Device, Photo, Schedule } = require('../src/models'); // Import ALL relevant models including Photo and Schedule
const retentionManager = require('../src/utils/retentionManager');
const { sequelize } = require('../src/config/db');
const { v4: uuidv4 } = require('uuid');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env --- (Оставляем без изменений)
function getApiKeysFromEnv() {
    const apiKeysEnv = process.env.API_KEYS;
    const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
    if (!apiKeysEnv) {
        console.warn('WARN [retention.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
    console.log(`[retention.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
    return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

// Вспомогательная функция для заголовков (Оставляем без изменений)
function getHeaders(apiKey = ADMIN_KEY) {
    return {
        headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
        timeout: 15000,
        validateStatus: () => true // Принимать все статусы
    };
}

// Вспомогательная функция для создания тестовых данных (Оставляем без изменений)
const createTestData = async (deviceId, daysAgo, count = 1) => {
    const timestamp = new Date();
    timestamp.setDate(timestamp.getDate() - daysAgo);
    const createdAt = new Date(timestamp); // Используем ту же дату для createdAt

    const sensorData = [];
    const historyData = [];
    const commandData = [];

    for (let i = 0; i < count; i++) {
        // Создаем команду ПЕРЕД историей, чтобы получить command_id
        const cmd = await Command.create({
             command_id: uuidv4(), // Генерируем UUID здесь
             device_id: deviceId,
             command_type: `test_getData_${daysAgo}_${i}`,
             created_at: createdAt, // Устанавливаем дату создания
             status: 'executed'
        });
        commandData.push(cmd);

        sensorData.push({ device_id: deviceId, temperature: 20 + i + daysAgo, timestamp: timestamp }); // Добавим daysAgo для уникальности
        historyData.push({
            device_id: deviceId,
            operation_type: 'sensor',
            success: true,
            timestamp: timestamp, // Устанавливаем дату timestamp
            command_id: cmd.command_id // Используем созданный ID
        });
        // Сдвигаем время немного назад для следующих записей, чтобы избежать точного совпадения
        timestamp.setMinutes(timestamp.getMinutes() - 1);
        createdAt.setMinutes(createdAt.getMinutes() - 1);
    }

    await SensorData.bulkCreate(sensorData);
    await OperationHistory.bulkCreate(historyData);
    // Команды уже созданы по одной
    console.log(`[TestData] Создано ${sensorData.length} записей SensorData, ${historyData.length} OperationHistory, ${commandData.length} Commands для ${daysAgo} дней назад.`);
};


describe('Data Retention API & Logic', function() {
    this.timeout(40000); // Увеличим общий таймаут
    let testDeviceId = null;
    let originalSettings;

    before(async function() {
        this.timeout(30000); // Таймаут для before
        // Сохраняем оригинальные настройки
        originalSettings = retentionManager.getRetentionSettings();
        console.log('[Retention Test Setup] Оригинальные настройки:', originalSettings);

        // --- ИСПРАВЛЕНИЕ: Правильный порядок очистки + НЕ используем truncate ---
        console.log('[Retention Test Setup] Очистка таблиц перед тестами...');
        try {
            // Сначала таблицы с внешними ключами НА Command (Photo, OperationHistory)
            await Photo.destroy({ where: {} });
            await OperationHistory.destroy({ where: {} });
            // Затем SensorData (зависит от Device)
            await SensorData.destroy({ where: {} });
             // Затем Schedule (зависит от Device)
            await Schedule.destroy({ where: {} });
            // Затем Command (зависит от Device)
            await Command.destroy({ where: {} });
            // Устройство удалится в after hook теста или будет создано здесь

            console.log('[Retention Test Setup] Таблицы очищены.');
        } catch (cleanupError) {
            console.error('[Retention Test Setup] Ошибка при очистке таблиц:', cleanupError);
            // Не прерываем setup, попробуем создать устройство
        }
        // --- КОНЕЦ ИСПРАВЛЕНИЯ ---

        // Создаем тестовое устройство
        // --- ИСПРАВЛЕНИЕ: Добавляем location ---
        const deviceData = {
            type: 'sensor',
            name: `Retention Sensor ${Date.now()}`,
            location: 'Retention Test Location', // <--- ДОБАВЛЕНО
            module: 'test_sensor_basic',
            interface_type: 'USB'
        };
        // --- КОНЕЦ ИСПРАВЛЕНИЯ ---
        try {
            const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
            if (res.status !== 201) {
                // Логируем ошибку, если она есть
                console.error(`[Retention Test Setup] Ошибка создания устройства: Статус ${res.status}`, res.data?.errors || res.data);
                throw new Error(`Не удалось создать тестовое устройство: Статус ${res.status}`);
            }
            testDeviceId = res.data.id;
            console.log(`[Retention Test Setup] Тестовое устройство создано: ${testDeviceId}`);
        } catch(deviceCreateError) {
            console.error(`[Retention Test Setup] КРИТИЧЕСКАЯ ОШИБКА создания устройства: ${deviceCreateError.response?.data || deviceCreateError.message}`);
            // Если не удалось создать устройство, прерываем тесты
            this.skip(); // Пропускаем остальные тесты в этом блоке
            return; // Выход из before
        }

        // Создаем тестовые данные разного возраста
        await createTestData(testDeviceId, 5, 2);    // 2 записи, 5 дней назад
        await createTestData(testDeviceId, 40, 3);   // 3 записи, 40 дней назад (для sensor_data)
        await createTestData(testDeviceId, 100, 4);  // 4 записи, 100 дней назад (для history)
        await createTestData(testDeviceId, 400, 1);  // 1 запись, 400 дней назад (для sensor_data)
        console.log('[Retention Test Setup] Тестовые данные созданы.');
    });

    after(async function() {
        this.timeout(20000); // Таймаут для after
        // Восстанавливаем оригинальные настройки
        if (originalSettings) {
            retentionManager.updateRetentionSettings(originalSettings);
            console.log('[Retention Test Cleanup] Восстановлены оригинальные настройки.');
        }
        // --- ИСПРАВЛЕНИЕ: Очистка с проверкой testDeviceId ---
        if (testDeviceId) {
            console.log(`[Retention Test Cleanup] Очистка данных для устройства ${testDeviceId}...`);
            try {
                // Удаляем данные перед удалением устройства (на всякий случай, если тесты логики не отработали)
                await SensorData.destroy({ where: { device_id: testDeviceId } });
                await OperationHistory.destroy({ where: { device_id: testDeviceId } });
                await Command.destroy({ where: { device_id: testDeviceId } });
                 await Photo.destroy({ where: { device_id: testDeviceId } }); // Добавим очистку фото
                 await Schedule.destroy({ where: { device_id: testDeviceId } }); // Добавим очистку расписаний
                console.log(`[Retention Test Cleanup] Данные для ${testDeviceId} удалены.`);

                // Удаляем само устройство
                await axios.delete(`${API_URL}/devices/${testDeviceId}`, getHeaders());
                console.log(`[Retention Test Cleanup] Устройство ${testDeviceId} удалено.`);
                testDeviceId = null; // Сбрасываем ID после удаления
            } catch (cleanupError) {
                console.warn(`[Retention Test Cleanup] Ошибка при очистке для ${testDeviceId}: ${cleanupError.message}`);
            }
        } else {
             console.log('[Retention Test Cleanup] testDeviceId не установлен, очистка данных/устройства пропущена.');
        }
        // --- КОНЕЦ ИСПРАВЛЕНИЯ ---
    });

    // --- Тесты API (Оставляем без изменений) ---
    describe('API /api/settings/retention', () => {

        it('should GET retention settings with admin key', async () => {
            const res = await axios.get(`${API_URL}/settings/retention`, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(200);
            expect(res.data).to.have.property('sensorDataRetentionDays');
            expect(res.data).to.have.property('historyRetentionDays');
        });

        it('should return 403 for GET with non-admin key', async () => {
            const resMgmt = await axios.get(`${API_URL}/settings/retention`, getHeaders(MANAGEMENT_KEY));
            expect(resMgmt.status).to.equal(403);
            const resRO = await axios.get(`${API_URL}/settings/retention`, getHeaders(READ_ONLY_KEY));
            expect(resRO.status).to.equal(403);
        });

        it('should PUT and update retention settings with admin key', async () => {
            const newSettings = {
                sensorDataRetentionDays: 180,
                historyRetentionDays: 60
            };
            const res = await axios.put(`${API_URL}/settings/retention`, newSettings, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(200);
            expect(res.data.sensorDataRetentionDays).to.equal(180);
            expect(res.data.historyRetentionDays).to.equal(60);

            // Проверяем, что настройки действительно обновились
            const checkRes = await axios.get(`${API_URL}/settings/retention`, getHeaders(ADMIN_KEY));
            expect(checkRes.data.sensorDataRetentionDays).to.equal(180);
            expect(checkRes.data.historyRetentionDays).to.equal(60);
        });

        it('should return 400 for PUT with invalid data', async () => {
            const invalidSettings = { sensorDataRetentionDays: 'abc' };
            const res = await axios.put(`${API_URL}/settings/retention`, invalidSettings, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(400);
            expect(res.data).to.have.property('errors');
        });

        it('should return 400 for PUT with negative days (except -1)', async () => {
            const invalidSettings = { historyRetentionDays: -5 };
            const res = await axios.put(`${API_URL}/settings/retention`, invalidSettings, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(400);
            expect(res.data).to.have.property('errors');
        });

        it('should return 403 for PUT with non-admin key', async () => {
            const newSettings = { sensorDataRetentionDays: 30 };
            const resMgmt = await axios.put(`${API_URL}/settings/retention`, newSettings, getHeaders(MANAGEMENT_KEY));
            expect(resMgmt.status).to.equal(403);
            const resRO = await axios.put(`${API_URL}/settings/retention`, newSettings, getHeaders(READ_ONLY_KEY));
            expect(resRO.status).to.equal(403);
        });
    });

    // --- Тесты логики очистки (Оставляем без изменений) ---
    describe('Cleanup Logic (retentionManager.cleanupOldData)', () => {
        const DEFAULT_RETENTION_SETTINGS = {
            sensorDataRetentionDays: 365,
            historyRetentionDays: 90,
        };
        // Инициализация настроек перед тестами логики
        before(async () => {
            if (!testDeviceId) {
                console.warn("[Cleanup Logic Pre-Check] testDeviceId не установлен, возможно тесты логики не будут корректны.");
                // Можно пропустить тесты логики, если устройство не создалось
                 this.skip(); // Пропускаем все тесты в этом блоке
            } else {
                 // Убедимся, что данные для теста есть
                const sensorCount = await SensorData.count({ where: { device_id: testDeviceId }});
                const historyCount = await OperationHistory.count({ where: { device_id: testDeviceId }});
                const commandCount = await Command.count({ where: { device_id: testDeviceId }});
                console.log(`[Cleanup Logic Pre-Check] Данные перед тестами: Sensor=${sensorCount}, History=${historyCount}, Command=${commandCount}`);
                if (sensorCount < 10 || historyCount < 10 || commandCount < 10) {
                     console.error("[Cleanup Logic Pre-Check] Недостаточно тестовых данных для проверки логики очистки!");
                     this.skip(); // Пропускаем, если данных нет
                }
            }
        });

        beforeEach(async () => {
            // Сбрасываем настройки к дефолтным перед каждым тестом логики
            await retentionManager.updateRetentionSettings(originalSettings || DEFAULT_RETENTION_SETTINGS); // Используем original или default
            await new Promise(resolve => setTimeout(resolve, 100)); // Небольшая пауза
        });

        it('should delete old sensor data based on sensorDataRetentionDays', async () => {
            if (!testDeviceId) this.skip(); // Пропускаем, если устройство не создано
            // Устанавливаем короткий срок для сенсоров
            await retentionManager.updateRetentionSettings({ sensorDataRetentionDays: 30 });

            const countBefore = await SensorData.count({ where: { device_id: testDeviceId }});
            expect(countBefore).to.equal(10); // 2+3+4+1

            await retentionManager.cleanupOldData();

            const countAfter = await SensorData.count({ where: { device_id: testDeviceId }});
            // Должны остаться только записи за 5 дней (2)
            expect(countAfter).to.equal(2, "Должны остаться только записи SensorData за последние 30 дней");

            const remaining = await SensorData.findAll({ where: { device_id: testDeviceId }});
            remaining.forEach(record => {
                const ageInDays = (new Date() - new Date(record.timestamp)) / (1000 * 60 * 60 * 24);
                expect(ageInDays).to.be.lessThanOrEqual(30.1); // С небольшим допуском
            });
        });

        it('should delete old history data based on historyRetentionDays', async () => {
            if (!testDeviceId) this.skip(); // Пропускаем, если устройство не создано
            // Устанавливаем короткий срок для истории
            await retentionManager.updateRetentionSettings({ historyRetentionDays: 95 }); // Удалит записи старше 95 дней

            const historyCountBefore = await OperationHistory.count({ where: { device_id: testDeviceId }});
            const commandCountBefore = await Command.count({ where: { device_id: testDeviceId }});
            // Данные могли быть удалены предыдущим тестом, если он упал. Пересоздадим их.
            if(historyCountBefore < 10) {
                console.warn("[History Test] Пересоздание данных для теста истории...");
                await OperationHistory.destroy({ where: {device_id: testDeviceId}});
                await Command.destroy({ where: {device_id: testDeviceId}});
                await createTestData(testDeviceId, 5, 2);
                await createTestData(testDeviceId, 40, 3);
                await createTestData(testDeviceId, 100, 4);
                await createTestData(testDeviceId, 400, 1);
            }


            const historyCountBeforeRetry = await OperationHistory.count({ where: { device_id: testDeviceId }});
            const commandCountBeforeRetry = await Command.count({ where: { device_id: testDeviceId }});
            expect(historyCountBeforeRetry).to.equal(10); // 2+3+4+1
            expect(commandCountBeforeRetry).to.equal(10);

            await retentionManager.cleanupOldData();

            const historyCountAfter = await OperationHistory.count({ where: { device_id: testDeviceId }});
            const commandCountAfter = await Command.count({ where: { device_id: testDeviceId }});

            // Должны удалиться записи за 100 и 400 дней (4 + 1 = 5)
            expect(historyCountAfter).to.equal(5, "Должны остаться записи OperationHistory за последние 95 дней");
            expect(commandCountAfter).to.equal(5, "Должны остаться записи Command за последние 95 дней");

            const remainingHistory = await OperationHistory.findAll({ where: { device_id: testDeviceId }});
            remainingHistory.forEach(record => {
                const ageInDays = (new Date() - new Date(record.timestamp)) / (1000 * 60 * 60 * 24);
                expect(ageInDays).to.be.lessThanOrEqual(95.1);
            });
            const remainingCommands = await Command.findAll({ where: { device_id: testDeviceId }});
            remainingCommands.forEach(record => {
                const ageInDays = (new Date() - new Date(record.created_at)) / (1000 * 60 * 60 * 24);
                expect(ageInDays).to.be.lessThanOrEqual(95.1);
            });
        });

        it('should not delete any data if retentionDays is -1', async () => {
            if (!testDeviceId) this.skip(); // Пропускаем, если устройство не создано
             // Пересоздаем данные, т.к. предыдущие тесты их удаляли
             console.warn("[No Delete Test] Пересоздание данных...");
             await SensorData.destroy({ where: { device_id: testDeviceId }});
             await OperationHistory.destroy({ where: { device_id: testDeviceId }});
             await Command.destroy({ where: { device_id: testDeviceId }});
             await createTestData(testDeviceId, 5, 2);
             await createTestData(testDeviceId, 40, 3);
             await createTestData(testDeviceId, 100, 4);
             await createTestData(testDeviceId, 400, 1);


            // Устанавливаем бессрочное хранение
            await retentionManager.updateRetentionSettings({ sensorDataRetentionDays: -1, historyRetentionDays: -1 });

            const sensorCountBefore = await SensorData.count({ where: { device_id: testDeviceId }});
            const historyCountBefore = await OperationHistory.count({ where: { device_id: testDeviceId }});
            const commandCountBefore = await Command.count({ where: { device_id: testDeviceId }});
            expect(sensorCountBefore).to.equal(10);
            expect(historyCountBefore).to.equal(10);
            expect(commandCountBefore).to.equal(10);

            await retentionManager.cleanupOldData();

            const sensorCountAfter = await SensorData.count({ where: { device_id: testDeviceId }});
            const historyCountAfter = await OperationHistory.count({ where: { device_id: testDeviceId }});
            const commandCountAfter = await Command.count({ where: { device_id: testDeviceId }});

            expect(sensorCountAfter).to.equal(sensorCountBefore, "Количество SensorData не должно измениться");
            expect(historyCountAfter).to.equal(historyCountBefore, "Количество OperationHistory не должно измениться");
            expect(commandCountAfter).to.equal(commandCountBefore, "Количество Command не должно измениться");
        });
    });

});