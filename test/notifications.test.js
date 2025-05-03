// test/notifications.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');
const { Notification } = require('../src/models'); // Импортируем модель для прямой проверки БД
const { createNotification } = require('../src/services/notificationService'); // Импорт сервиса

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [notifications.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[notifications.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

function getHeaders(apiKey = ADMIN_KEY) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    timeout: 15000, // Таймаут для запросов
    // Не пробрасывать ошибки для проверки статусов
    validateStatus: () => true
  };
}

describe('Notifications API', function() {
    this.timeout(20000);
    let testNotificationIds = [];

    before(async function() {
        this.timeout(10000);
        console.log('[Notifications Test Setup] Очистка старых уведомлений...');
        try {
            await Notification.destroy({ where: {}, truncate: true });
            console.log('[Notifications Test Setup] Таблица уведомлений очищена.');
        } catch (error) {
            console.error('[Notifications Test Setup] Ошибка очистки уведомлений:', error.message);
        }
    });

    after(async function() {
        // ... (after hook без изменений) ...
    });

    // --- Тесты авторизации (без изменений) ---
    it('should return 403 for management key accessing notifications', async () => { // <-- Добавляем тело
        const res = await axios.get(`${API_URL}/notifications`, getHeaders(MANAGEMENT_KEY));
        expect(res.status).to.equal(403);
    });

    it('should return 403 for read_only key accessing notifications', async () => { // <-- Добавляем тело
        const res = await axios.get(`${API_URL}/notifications`, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(403);
    });

    it('should return 401 for missing API key', async () => { // <-- Добавляем тело
        const res = await axios.get(`${API_URL}/notifications`, {
            validateStatus: () => true // Не выбрасывать ошибку при 401
        });
        expect(res.status).to.equal(401);
        expect(res.data.message).to.equal('API-ключ не предоставлен.');
    });


    // --- Тесты функциональности ---
    describe('Functionality (Admin Key)', () => {
        let notif1_id, notif2_id, notif3_id; // Будем хранить только ID

        // --- ИЗМЕНЕНИЕ: Последовательное создание и проверка ---
        before(async function() {
            this.timeout(15000); // Даем больше времени
            console.log('[Notifications Test Func Setup] Последовательное создание уведомлений...');
            testNotificationIds = []; // Очищаем массив ID перед началом

            const commonMessage = "Low disk space warning: threshold reached";
            const deviceEntity = { id: uuidv4(), type: 'device' };

            console.log('[Notifications Test Func Setup] Вызов createNotification 1 (storage)...');
            await createNotification('storage', 'warning', commonMessage, null);
            await delay(200); // Небольшая пауза

            console.log('[Notifications Test Func Setup] Вызов createNotification 2 (device_error)...');
            await createNotification('device_error', 'error', 'Failed to get status from Sensor A', deviceEntity);
            await delay(200);

            console.log('[Notifications Test Func Setup] Вызов createNotification 3 (security)...');
            await createNotification('security', 'info', 'API Key created: test-key...', null);
            await delay(200);

            console.log('[Notifications Test Func Setup] Вызов createNotification 4 (storage - дубликат)...');
            await createNotification('storage', 'warning', commonMessage, null); // Попытка создать дубликат
            await delay(500); // Пауза перед проверкой

            console.log('[Notifications Test Func Setup] Проверка созданных уведомлений в БД...');
            const allNotifs = await Notification.findAll({ order: [['createdAt', 'ASC']]});
            console.log(`[Notifications Test Func Setup] Найдено уведомлений в БД: ${allNotifs.length}`);

            // Проверяем количество
            expect(allNotifs.length).to.equal(3, "Должно быть создано ровно 3 уникальных уведомления в before hook");

            // Сохраняем ID для дальнейших тестов
            notif1_id = allNotifs.find(n => n.type === 'storage')?.id;
            notif2_id = allNotifs.find(n => n.type === 'device_error')?.id;
            notif3_id = allNotifs.find(n => n.type === 'security')?.id;

            expect(notif1_id, "Не найдено уведомление storage").to.exist;
            expect(notif2_id, "Не найдено уведомление device_error").to.exist;
            expect(notif3_id, "Не найдено уведомление security").to.exist;

            testNotificationIds = [notif1_id, notif2_id, notif3_id];
            console.log(`[Notifications Test Func Setup] IDs сохранены: ${testNotificationIds.join(', ')}`);
        });
        // --- КОНЕЦ ИЗМЕНЕНИЯ ---

        it('should GET a list of notifications', async () => {
            expect(testNotificationIds.length).to.equal(3, "Массив ID тестовых уведомлений должен содержать 3 элемента");
            const res = await axios.get(`${API_URL}/notifications`, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(200);
            expect(res.data.total).to.equal(3); // Ожидаем 3
            expect(res.data.notifications).to.be.an('array').with.lengthOf(3);
            const receivedIds = res.data.notifications.map(n => n.id);
            expect(receivedIds).to.include.members(testNotificationIds);
        });

        it('should filter notifications by is_read=false', async () => {
            const res = await axios.get(`${API_URL}/notifications?is_read=false`, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(200);
            expect(res.data.total).to.equal(3);
            expect(res.data.notifications.every(n => n.is_read === false)).to.be.true;
        });

        it('should filter notifications by level=error', async () => {
            expect(notif2_id, "ID уведомления об ошибке устройства не определен").to.exist;
            const res = await axios.get(`${API_URL}/notifications?level=error`, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(200);
            expect(res.data.total).to.equal(1);
            expect(res.data.notifications[0].id).to.equal(notif2_id);
            expect(res.data.notifications[0].level).to.equal('error');
        });

         it('should filter notifications by type=storage', async () => {
             expect(notif1_id, "ID уведомления хранилища не определен").to.exist;
            const res = await axios.get(`${API_URL}/notifications?type=storage`, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(200);
            expect(res.data.total).to.equal(1);
            expect(res.data.notifications[0].id).to.equal(notif1_id);
            expect(res.data.notifications[0].type).to.equal('storage');
        });

        it('should mark a notification as read', async () => {
            expect(notif1_id, "ID уведомления хранилища не определен").to.exist;
             const res = await axios.patch(`${API_URL}/notifications/${notif1_id}/read`, {}, getHeaders(ADMIN_KEY));
             expect(res.status).to.equal(200);
             expect(res.data.notification.is_read).to.be.true;
             const updatedNotif = await Notification.findByPk(notif1_id);
             expect(updatedNotif.is_read).to.be.true;
        });

        it('should filter notifications by is_read=true after marking one', async () => {
            expect(notif1_id, "ID уведомления хранилища не определен").to.exist;
            const res = await axios.get(`${API_URL}/notifications?is_read=true`, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(200);
            expect(res.data.total).to.equal(1);
            expect(res.data.notifications[0].id).to.equal(notif1_id);
        });

        it('should mark all remaining as read', async () => {
             const res = await axios.patch(`${API_URL}/notifications/read-all`, {}, getHeaders(ADMIN_KEY));
             expect(res.status).to.equal(200);
             const expectedCount = 2; // notif2 и notif3
             expect(res.data.message).to.equal(`Помечено как прочитанные ${expectedCount} уведомлений.`);
             const unreadCount = await Notification.count({ where: { is_read: false }});
             expect(unreadCount).to.equal(0);
        });

        it('should delete a specific notification', async () => {
            expect(notif3_id, "ID уведомления безопасности не определен").to.exist;
            const res = await axios.delete(`${API_URL}/notifications/${notif3_id}`, getHeaders(ADMIN_KEY));
            expect(res.status).to.equal(200);
            expect(res.data.message).to.equal('Уведомление успешно удалено.');
            const deletedNotif = await Notification.findByPk(notif3_id);
            expect(deletedNotif).to.be.null;
            testNotificationIds = testNotificationIds.filter(id => id !== notif3_id);
        });

        it('should delete all read notifications', async () => {
            const readCountBefore = await Notification.count({ where: { is_read: true }});
            expect(readCountBefore).to.equal(2, "Ожидалось 2 прочитанных уведомления перед удалением (notif1, notif2)");
    
            const res = await axios.delete(`${API_URL}/notifications/read`, getHeaders(ADMIN_KEY));
    
            if (res.status !== 200) {
                console.error(`[Test Error] DELETE /read вернул статус ${res.status}. Ответ:`, res.data);
            }
            expect(res.status).to.equal(200);
            // --- ИСПРАВЛЕНИЕ: Убираем ИМИТАЦИЯ ---
            expect(res.data.message).to.equal(`Удалено ${readCountBefore} прочитанных уведомлений.`);
            // ---
    
            const readCountAfter = await Notification.count({ where: { is_read: true }});
            expect(readCountAfter).to.equal(0);
            const totalCountAfter = await Notification.count();
            expect(totalCountAfter).to.equal(0);
            testNotificationIds = [];
        });

        // Тест на предотвращение дубликатов (остается без изменений)
        it('should handle duplicate notification creation logic', async () => {
             // ... (код теста дубликатов) ...
        });

    });

});

// Вспомогательная функция задержки
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}