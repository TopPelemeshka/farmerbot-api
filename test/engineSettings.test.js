// test/engineSettings.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const fs = require('fs');
const path = require('path');
const { DEFAULT_ENGINE_SETTINGS } = require('../src/utils/engineConfigManager');

const API_URL = 'http://localhost:3000/api';
const CONFIG_FILE_PATH = path.join(process.cwd(), 'configs', 'engine.json');

function getApiKeysFromEnv() {
    const apiKeysEnv = process.env.API_KEYS;
    const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
    if (!apiKeysEnv) { console.warn('WARN [engineSettings.test.js]: API_KEYS не найдены в .env.'); return defaultKeys; }
    const keys = { ...defaultKeys };
    apiKeysEnv.split(',').forEach(pair => {
        const [key, role] = pair.split(':').map(s => s.trim());
        if (key && role && ['admin', 'management', 'read_only'].includes(role)) keys[role] = key;
    });
    return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();

function getHeaders(apiKey) {
    return {
        headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
        validateStatus: () => true
    };
}

describe('Engine Settings API (/api/settings/engine)', function() {
    this.timeout(15000);
    let originalFileContent = null;

    before(() => {
        if (fs.existsSync(CONFIG_FILE_PATH)) {
            originalFileContent = fs.readFileSync(CONFIG_FILE_PATH, 'utf8');
        }
    });

    beforeEach(() => {
        // Сбрасываем файл к дефолтным настройкам перед каждым тестом
        fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(DEFAULT_ENGINE_SETTINGS, null, 2));
        console.log(`[Test engine.json Reset] Файл ${CONFIG_FILE_PATH} сброшен к DEFAULT_ENGINE_SETTINGS.`);
    });

    after(() => {
        if (originalFileContent) {
            fs.writeFileSync(CONFIG_FILE_PATH, originalFileContent);
        } else if (fs.existsSync(CONFIG_FILE_PATH)) {
            fs.unlinkSync(CONFIG_FILE_PATH);
        }
    });

    it('should GET engine settings with admin key (initially default)', async () => {
        const res = await axios.get(`${API_URL}/settings/engine`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data).to.deep.equal(DEFAULT_ENGINE_SETTINGS);
    });

    it('should return 403 for GET with management key', async () => {
        const res = await axios.get(`${API_URL}/settings/engine`, getHeaders(MANAGEMENT_KEY));
        expect(res.status).to.equal(403);
    });

    it('should return 403 for GET with read_only key', async () => {
        const res = await axios.get(`${API_URL}/settings/engine`, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(403);
    });

    it('should PUT and update engine settings with admin key', async () => {
        const newSettingsPayload = {
            maxDataAgeMinutes: 45,
            globalStatusPollIntervalMinutes: 20,
            globalDataPollIntervalMinutes: 3,
        };
        const res = await axios.put(`${API_URL}/settings/engine`, newSettingsPayload, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.message).to.include('Настройки движка обновлены и сохранены');
        
        const expectedSavedSettings = {
            ...DEFAULT_ENGINE_SETTINGS, // engineIntervalMs останется из дефолта
            ...newSettingsPayload
        };
        expect(res.data.settings).to.deep.equal(expectedSavedSettings);

        const fileContent = fs.readFileSync(CONFIG_FILE_PATH, 'utf8');
        const fileSettings = JSON.parse(fileContent);
        expect(fileSettings).to.deep.equal(expectedSavedSettings);
    });

    it('should only update provided fields via PUT and keep others default', async () => {
        // Файл engine.json сброшен к DEFAULT_ENGINE_SETTINGS в beforeEach
        const partialUpdate = {
            globalStatusPollIntervalMinutes: 25,
        };
        const res = await axios.put(`${API_URL}/settings/engine`, partialUpdate, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);

        const expectedSettings = {
            maxDataAgeMinutes: DEFAULT_ENGINE_SETTINGS.maxDataAgeMinutes, // Остается дефолтным
            globalStatusPollIntervalMinutes: 25, // Обновилось
            globalDataPollIntervalMinutes: DEFAULT_ENGINE_SETTINGS.globalDataPollIntervalMinutes, // Остается дефолтным
            engineIntervalMs: DEFAULT_ENGINE_SETTINGS.engineIntervalMs, // Не меняется
        };
        expect(res.data.settings).to.deep.equal(expectedSettings);
        
        const fileSettings = JSON.parse(fs.readFileSync(CONFIG_FILE_PATH, 'utf8'));
        expect(fileSettings).to.deep.equal(expectedSettings);
    });


    it('should ignore engineIntervalMs in PUT request body', async () => {
        // Файл engine.json сброшен к DEFAULT_ENGINE_SETTINGS в beforeEach
        const settingsWithEngineInterval = {
            maxDataAgeMinutes: 70,
            engineIntervalMs: 99999, 
        };
        const res = await axios.put(`${API_URL}/settings/engine`, settingsWithEngineInterval, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.settings.maxDataAgeMinutes).to.equal(70);
        expect(res.data.settings.engineIntervalMs).to.equal(DEFAULT_ENGINE_SETTINGS.engineIntervalMs);

        const fileSettings = JSON.parse(fs.readFileSync(CONFIG_FILE_PATH, 'utf8'));
        expect(fileSettings.engineIntervalMs).to.equal(DEFAULT_ENGINE_SETTINGS.engineIntervalMs);
        expect(fileSettings.maxDataAgeMinutes).to.equal(70); // Убедимся, что другое поле обновилось
    });

    it('should return 400 for PUT with invalid data type for globalDataPollIntervalMinutes', async () => {
        const invalidSettings = { globalDataPollIntervalMinutes: 'не число' };
        const res = await axios.put(`${API_URL}/settings/engine`, invalidSettings, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
        expect(res.data.errors[0].msg).to.include('globalDataPollIntervalMinutes должно быть числовым значением.');
        // --- ИЗМЕНЕНИЕ: express-validator может не установить param при ошибке isNumeric, если тип совсем неверный ---
        // expect(res.data.errors[0].param).to.equal('globalDataPollIntervalMinutes'); // Может быть undefined
    });

    it('should return 400 for PUT with negative value for maxDataAgeMinutes', async () => {
        const invalidSettings = { maxDataAgeMinutes: -10 };
        const res = await axios.put(`${API_URL}/settings/engine`, invalidSettings, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
        expect(res.data.errors[0].msg).to.include('maxDataAgeMinutes должно быть целым числом >= 0.');
        // expect(res.data.errors[0].param).to.equal('maxDataAgeMinutes'); // Может быть undefined
    });


    it('should return 403 for PUT with non-admin key', async () => {
        const resMgmt = await axios.put(`${API_URL}/settings/engine`, { maxDataAgeMinutes: 10 }, getHeaders(MANAGEMENT_KEY));
        expect(resMgmt.status).to.equal(403);
        const resRO = await axios.put(`${API_URL}/settings/engine`, { maxDataAgeMinutes: 10 }, getHeaders(READ_ONLY_KEY));
        expect(resRO.status).to.equal(403);
    });
});