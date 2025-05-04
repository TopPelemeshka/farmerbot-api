// test/logs.test.js

require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const fs = require('fs');
const path = require('path');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env --- (без изменений)
function getApiKeysFromEnv() {
    const apiKeysEnv = process.env.API_KEYS;
    const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
    if (!apiKeysEnv) {
        console.warn('WARN [logs.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
    console.log(`[logs.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}..., Management: ${keys.management.substring(0, 4)}..., ReadOnly: ${keys.read_only.substring(0, 4)}...`);
    return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

// Вспомогательная функция для получения заголовков (без изменений)
function getHeaders(apiKey) {
    return {
        headers: {
            'x-api-key': apiKey,
            'Content-Type': 'application/json',
        },
        validateStatus: function (status) {
            return status >= 200 && status < 500; // Принимаем 4xx ошибки
        },
        timeout: 10000
    };
}

// Вспомогательные функции для дат (без изменений)
const getCurrentDateString = () => new Date().toISOString().slice(0, 10);
const getYesterdayDateString = () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return yesterday.toISOString().slice(0, 10);
};
const getFutureDateString = (days = 2) => {
    const future = new Date();
    future.setDate(future.getDate() + days);
    return future.toISOString().slice(0, 10);
};

// Вспомогательная функция для создания тестового лог-файла (без изменений)
const createTestLogFile = (dateString, contentLines) => {
    const logsDir = path.join(process.cwd(), 'logs');
    if (!fs.existsSync(logsDir)) {
        fs.mkdirSync(logsDir, { recursive: true });
    }
    const logFilePath = path.join(logsDir, `combined-${dateString}.log`);
    fs.writeFileSync(logFilePath, contentLines.join('\n'));
    console.log(`[Test Setup] Создан/Перезаписан тестовый лог-файл: ${logFilePath} с ${contentLines.length} строками.`);
    return logFilePath;
};

describe('Logs API (GET /api/logs)', function() {
    this.timeout(15000);

    const todayDate = getCurrentDateString();
    const yesterdayDate = getYesterdayDateString();
    let todayLogPath;
    let yesterdayLogPath;

    // Используем только yesterdayLogContent для стабильной проверки
    const yesterdayLogContent = [
        `${yesterdayDate} 23:59:58 [INFO]: Daily cleanup routine started.`,
        `${yesterdayDate} 23:59:59 [INFO]: Daily cleanup routine finished.`,
    ];
    const NUM_YESTERDAY_LOGS = yesterdayLogContent.length; // = 2

    // Создаем пустой файл за сегодня, чтобы эндпоинт его нашел, но не проверяем содержимое
    const todayLogContent = [`${todayDate} 00:00:01 [INFO]: Test log file created.`];


    before(() => {
        todayLogPath = createTestLogFile(todayDate, todayLogContent); // Создаем, но не будем проверять содержимое
        yesterdayLogPath = createTestLogFile(yesterdayDate, yesterdayLogContent);
    });

    after(() => {
        if (todayLogPath && fs.existsSync(todayLogPath)) fs.unlinkSync(todayLogPath);
        if (yesterdayLogPath && fs.existsSync(yesterdayLogPath)) fs.unlinkSync(yesterdayLogPath);
        console.log('[Test Cleanup] Тестовые лог-файлы удалены.');
    });

    // --- Тесты авторизации ---
    it('should return 403 for management key', async () => {
        const res = await axios.get(`${API_URL}/logs`, getHeaders(MANAGEMENT_KEY));
        expect(res.status).to.equal(403);
    });

    it('should return 403 for read_only key', async () => {
        const res = await axios.get(`${API_URL}/logs`, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(403);
    });

    it('should return 401 for missing API key', async () => {
        const res = await axios.get(`${API_URL}/logs`, { validateStatus: () => true });
        expect(res.status).to.equal(401);
    });

    // --- Основные функциональные тесты ---
    it('should return 200 OK and correct structure for today (default)', async () => {
        const res = await axios.get(`${API_URL}/logs`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data).to.be.an('object');
        expect(res.data).to.have.all.keys('total', 'page', 'limit', 'totalPages', 'logFilePath', 'logs');
        expect(res.data.logFilePath).to.contain(todayDate);
        expect(res.data.logs).to.be.an('array');
    });

    it('should get logs for a specific past date with correct count', async () => {
        const res = await axios.get(`${API_URL}/logs?date=${yesterdayDate}`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        // Для статичного файла прошлого дня проверяем точное количество
        expect(res.data.total).to.equal(NUM_YESTERDAY_LOGS);
        expect(res.data.logs.length).to.equal(NUM_YESTERDAY_LOGS);
    });

    it('should return 404 if log file for the specified date does not exist', async () => {
        const futureDate = getFutureDateString(2);
        const res = await axios.get(`${API_URL}/logs?date=${futureDate}`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(404);
        expect(res.data.message).to.equal(`Файл логов для даты ${futureDate} не найден.`);
    });

    // --- Тесты валидации параметров (оставляем) ---
    it('should return 400 for invalid date format', async () => {
        const res = await axios.get(`${API_URL}/logs?date=2023-13-01`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
    });
    it('should return 400 for invalid level', async () => {
        const res = await axios.get(`${API_URL}/logs?level=critical`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
    });
    it('should return 400 for invalid page number (zero)', async () => {
        const res = await axios.get(`${API_URL}/logs?page=0`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
    });
    it('should return 400 for invalid page number (string)', async () => {
        const res = await axios.get(`${API_URL}/logs?page=abc`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
    });
    it('should return 400 for invalid limit (zero)', async () => {
        const res = await axios.get(`${API_URL}/logs?limit=0`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
    });
    it('should return 400 for invalid limit (too high)', async () => {
        const res = await axios.get(`${API_URL}/logs?limit=500`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
    });
    it('should return 400 for invalid limit (string)', async () => {
        const res = await axios.get(`${API_URL}/logs?limit=xyz`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
    });
});