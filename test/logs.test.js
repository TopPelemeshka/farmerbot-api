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
      return status >= 200 && status < 500;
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
// --- НОВАЯ ФУНКЦИЯ ---
const getFutureDateString = (days = 2) => {
    const future = new Date();
    future.setDate(future.getDate() + days);
    return future.toISOString().slice(0, 10);
};
// --- ---

// Вспомогательная функция для создания тестового лог-файла (без изменений)
const createTestLogFile = (dateString, contentLines) => {
    const logsDir = path.join(process.cwd(), 'logs');
    if (!fs.existsSync(logsDir)) {
        fs.mkdirSync(logsDir, { recursive: true });
    }
    const logFilePath = path.join(logsDir, `combined-${dateString}.log`);
    fs.writeFileSync(logFilePath, contentLines.join('\n'));
    console.log(`[Test Setup] Создан тестовый лог-файл: ${logFilePath} с ${contentLines.length} строками.`);
    return logFilePath;
};

describe('Logs API (GET /api/logs)', function() {
    this.timeout(15000);

    const todayDate = getCurrentDateString();
    const yesterdayDate = getYesterdayDateString();
    let todayLogPath;
    let yesterdayLogPath;

    const todayLogContent = [
        `${todayDate} 10:00:01 [INFO]: Server startup sequence initiated.`,
        `${todayDate} 10:00:05 [DEBUG]: Database connection successful.`,
        `${todayDate} 10:00:10 [INFO]: Listening on port 3000.`,
        `${todayDate} 10:05:15 [WARN]: Low disk space warning: 850MB remaining.`,
        `${todayDate} 10:10:20 [ERROR]: Failed to connect to device XYZ: Timeout`,
        `${todayDate} 10:10:21 [INFO]: Retrying connection to device XYZ...`,
        `This is a malformed line without proper format.`,
        `${todayDate} 10:15:00 [WARN]: Configuration value 'timeout' is deprecated.`,
    ];
    const yesterdayLogContent = [
        `${yesterdayDate} 23:59:58 [INFO]: Daily cleanup routine started.`,
        `${yesterdayDate} 23:59:59 [INFO]: Daily cleanup routine finished.`,
    ];

    before(() => {
        todayLogPath = createTestLogFile(todayDate, todayLogContent);
        yesterdayLogPath = createTestLogFile(yesterdayDate, yesterdayLogContent);
    });

    after(() => {
        if (todayLogPath && fs.existsSync(todayLogPath)) fs.unlinkSync(todayLogPath);
        if (yesterdayLogPath && fs.existsSync(yesterdayLogPath)) fs.unlinkSync(yesterdayLogPath);
        console.log('[Test Cleanup] Тестовые лог-файлы удалены.');
    });

    // --- Тесты авторизации (без изменений) ---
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

    // --- Тесты функциональности (без изменений, КРОМЕ ТЕСТА 404) ---
    it('should get logs for today (default) with admin key', async () => {
        const res = await axios.get(`${API_URL}/logs`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        // ... остальные проверки ...
        expect(res.data.total).to.equal(todayLogContent.length);
        expect(res.data.logs.length).to.equal(todayLogContent.length);
        expect(res.data.logs[0]).to.deep.equal({
            timestamp: `${todayDate} 10:00:01`, level: 'info', message: 'Server startup sequence initiated.'
        });
        expect(res.data.logs[6].level).to.equal('unknown');
    });

    it('should get logs for a specific past date', async () => {
        const res = await axios.get(`${API_URL}/logs?date=${yesterdayDate}`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        // ... остальные проверки ...
        expect(res.data.total).to.equal(yesterdayLogContent.length);
        expect(res.data.logs.length).to.equal(yesterdayLogContent.length);
    });

    // --- ИСПРАВЛЕННЫЙ ТЕСТ 404 ---
    it('should return 404 if log file for the specified date does not exist', async () => {
        const futureDate = getFutureDateString(2); // Берем дату через 2 дня
        const res = await axios.get(`${API_URL}/logs?date=${futureDate}`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(404); // Теперь ожидаем 404
        expect(res.data.message).to.equal(`Файл логов для даты ${futureDate} не найден.`);
    });
    // --- КОНЕЦ ИСПРАВЛЕНИЯ ---

    // --- Тесты фильтрации (без изменений) ---
    it('should filter logs by level (error)', async () => {
        const res = await axios.get(`${API_URL}/logs?level=error`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.total).to.equal(1);
        expect(res.data.logs.length).to.equal(1);
        expect(res.data.logs[0].level).to.equal('error');
    });

    it('should filter logs by level (warn, case-insensitive)', async () => {
        const res = await axios.get(`${API_URL}/logs?level=WARN`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.total).to.equal(2);
        expect(res.data.logs.length).to.equal(2);
    });

    it('should return empty logs if level filter matches nothing', async () => {
        const res = await axios.get(`${API_URL}/logs?level=silly`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.total).to.equal(0);
    });

    // --- Тесты пагинации (без изменений) ---
    it('should paginate logs correctly (page 1, limit 3)', async () => {
        const res = await axios.get(`${API_URL}/logs?limit=3`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.page).to.equal(1);
        expect(res.data.limit).to.equal(3);
        expect(res.data.logs.length).to.equal(3);
        expect(res.data.total).to.equal(todayLogContent.length);
        expect(res.data.totalPages).to.equal(Math.ceil(todayLogContent.length / 3));
    });

    it('should paginate logs correctly (page 2, limit 3)', async () => {
        const res = await axios.get(`${API_URL}/logs?limit=3&page=2`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.page).to.equal(2);
        expect(res.data.limit).to.equal(3);
        expect(res.data.logs.length).to.equal(3);
        expect(res.data.total).to.equal(todayLogContent.length);
    });

    it('should return empty logs for a page beyond the total pages', async () => {
        const totalPages = Math.ceil(todayLogContent.length / 3);
        const res = await axios.get(`${API_URL}/logs?limit=3&page=${totalPages + 1}`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.page).to.equal(totalPages + 1);
        expect(res.data.logs.length).to.equal(0);
        expect(res.data.total).to.equal(todayLogContent.length);
    });

    it('should handle pagination combined with level filtering', async () => {
         const res = await axios.get(`${API_URL}/logs?level=info&limit=2&page=2`, getHeaders(ADMIN_KEY));
         expect(res.status).to.equal(200);
         expect(res.data.page).to.equal(2);
         expect(res.data.limit).to.equal(2);
         expect(res.data.total).to.equal(3); // INFO: 3 записи
         expect(res.data.totalPages).to.equal(2); // ceil(3/2) = 2
         expect(res.data.logs.length).to.equal(1); // На второй странице 1 запись
         expect(res.data.logs[0].level).to.equal('info');
         expect(res.data.logs[0].message).to.include('Retrying connection');
    });

    // --- Тесты валидации параметров (без изменений) ---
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