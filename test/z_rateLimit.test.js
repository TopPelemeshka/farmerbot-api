// test/rateLimit.test_selected.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  // Используем любой ключ, так как лимитер по IP
  const defaultKey = apiKeysEnv ? apiKeysEnv.split(',')[0].split(':')[0].trim() : 'cucumber';
  if (!apiKeysEnv) {
    console.warn('WARN [rateLimit.test.js]: API_KEYS не найдены в .env. Используется ключ по умолчанию.');
  }
  const key = defaultKey || 'cucumber'; // Запасной вариант
  console.log(`[rateLimit.test.js] Используемый ключ: ${key.substring(0, 4)}...`);
  return key;
}
const TEST_API_KEY = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

function getHeaders(apiKey = TEST_API_KEY) {
  return {
    headers: {
      'x-api-key': apiKey,
    },
    // Важно для тестов rate limit: не пробрасывать ошибку 429
    validateStatus: function (status) {
      return status >= 200 && status < 500; // Принимаем и 429
    },
     timeout: 500 // Короткий таймаут, чтобы быстрее отправлять запросы
  };
}

describe('API Rate Limiting', function() {
  // Увеличиваем таймаут значительно, так как отправляем много запросов
  this.timeout(120000); // 2 минуты

  // --- ИЗМЕНЕНИЕ: Обновляем лимиты согласно вашим настройкам (500/10 мин) ---
  const RATE_LIMIT = 500; // ВАШ НОВЫЙ ЛИМИТ
  const NUM_REQUESTS = RATE_LIMIT + 20; // Отправляем немного больше нового лимита
  // --- КОНЕЦ ИЗМЕНЕНИЯ ---

  it(`should allow up to ${RATE_LIMIT} requests and then return 429`, async () => {
    console.log(`[Rate Limit Test] Отправка ${NUM_REQUESTS} запросов для проверки лимита (${RATE_LIMIT} / 10 min)...`);
    const requests = [];
    const requestPromises = [];

    // Используем цикл for...of с await внутри, чтобы контролировать отправку
    // Это медленнее, но надежнее для проверки rate limit
    let successCount = 0;
    let rateLimitCount = 0;
    let otherErrorCount = 0;

    const startTime = Date.now();

    for (let i = 0; i < NUM_REQUESTS; i++) {
        try {
            const res = await axios.get(`${API_URL}/devices`, getHeaders());
             if (res.status === 200) {
                successCount++;
            } else if (res.status === 429) {
                rateLimitCount++;
                console.log(`[Rate Limit Test] Получен 429 на запросе ${i + 1}.`);
                // Можно прекратить отправку после первого 429, чтобы ускорить тест
                // break;
            } else {
                otherErrorCount++;
                console.warn(`[Rate Limit Test] Неожиданный статус ${res.status} в ответе ${i + 1}:`, res.data);
            }
        } catch(error) {
            otherErrorCount++;
            console.error(`[Rate Limit Test] Ошибка запроса ${i + 1}:`, error.message);
        }
        // Небольшая пауза, чтобы не перегрузить Event Loop мгновенно
        if (i % 50 === 0) {
             await new Promise(resolve => setImmediate(resolve)); // Отдаем управление на мгновение
        }
    }

    const endTime = Date.now();
    console.log(`[Rate Limit Test] Отправка ${NUM_REQUESTS} запросов заняла ${(endTime - startTime)/1000} сек.`);
    console.log(`[Rate Limit Test] Результаты: Успешно (200): ${successCount}, Превышен лимит (429): ${rateLimitCount}, Другие ошибки: ${otherErrorCount}`);

    // Проверяем, что были успешные запросы
    expect(successCount).to.be.greaterThan(0, 'Должен быть хотя бы один успешный запрос');
    // Проверяем, что были запросы, заблокированные лимитером
    expect(rateLimitCount).to.be.greaterThan(0, 'Должны быть запросы, заблокированные лимитером (429)');
    // Проверяем, что количество успешных запросов не превышает лимит
    expect(successCount).to.be.at.most(RATE_LIMIT, `Количество успешных запросов не должно превышать ${RATE_LIMIT}`);
  });
});