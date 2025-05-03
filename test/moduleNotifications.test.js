// test/moduleNotifications.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');
const { Notification } = require('../src/models');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber' }; // Достаточно админского ключа
  if (!apiKeysEnv) {
    console.warn('WARN [moduleNotifications.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
    return defaultKeys;
  }
  const keys = { ...defaultKeys };
  const pairs = apiKeysEnv.split(',');
  pairs.forEach(pair => {
    const [key, role] = pair.split(':').map(s => s.trim());
    if (key && role && role === 'admin') {
      keys[role] = key;
    }
  });
  console.log(`[moduleNotifications.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

function getHeaders(apiKey = ADMIN_KEY) {
  return {
    headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
    timeout: 15000,
    validateStatus: () => true // Принимать все статусы
  };
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

describe('Module Triggered Notifications', function() {
    this.timeout(35000); // Общий таймаут

    let ventilationDeviceId = null;
    const deviceName = `Vent Filter Notif Test ${Date.now()}`;

    before(async function() {
        this.timeout(20000);
        console.log('[Module Notif Test Setup] Создание и активация тестовой вентиляции...');

        // Очистка старых устройств
        try {
            const getRes = await axios.get(`${API_URL}/devices`, getHeaders());
            if (getRes.status === 200) {
                const oldDevice = getRes.data.find(d => d.name === deviceName);
                if (oldDevice) {
                    console.log(`[Module Notif Test Setup] Найдено старое устройство ${oldDevice.id}, удаляем...`);
                    await axios.delete(`${API_URL}/devices/${oldDevice.id}`, getHeaders());
                }
            }
        } catch(e) { console.warn("[Module Notif Test Setup] Не удалось проверить/удалить старую вентиляцию:", e.message); }

        // Очистка старых уведомлений для этого типа
        try {
             await Notification.destroy({ where: { type: 'device_maintenance' }});
             console.log('[Module Notif Test Setup] Старые уведомления device_maintenance удалены.');
        } catch (e) { console.warn("[Module Notif Test Setup] Ошибка очистки старых уведомлений:", e.message); }


        // Создание устройства
        const deviceData = {
            type: 'ventilation',
            name: deviceName,
            location: 'Test Vent Location',
            module: 'test_ventilation_basic', // Модуль, который мы изменили
            interface_type: 'USB',
            performance: 1500
        };
        try {
            const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
            expect(res.status, `Ошибка создания устройства: ${res.data?.message || 'N/A'}`).to.equal(201);
            ventilationDeviceId = res.data.id;

            // Активация
            const activateRes = await axios.patch(`${API_URL}/devices/${ventilationDeviceId}/activate`, {}, getHeaders());
            expect(activateRes.status, `Ошибка активации устройства: ${activateRes.data?.message || 'N/A'}`).to.equal(200);
            console.log(`[Module Notif Test Setup] Вентиляция ${ventilationDeviceId} создана и активирована.`);
            await delay(1000); // Пауза
        } catch (error) {
             console.error("[Module Notif Test Setup] КРИТИЧЕСКАЯ ОШИБКА:", error.response?.data || error.message);
             throw error;
        }
    });

    after(async function() {
        this.timeout(15000);
        console.log('[Module Notif Test Cleanup] Удаление тестовой вентиляции...');
        if (ventilationDeviceId) {
            try {
                await axios.delete(`${API_URL}/devices/${ventilationDeviceId}`, getHeaders());
                console.log(`[Module Notif Test Cleanup] Вентиляция ${ventilationDeviceId} удалена.`);
            } catch (error) {
                if (!error.response || error.response.status !== 404) {
                    console.warn(`[Module Notif Test Cleanup] Ошибка удаления вентиляции ${ventilationDeviceId}:`, error.response?.data || error.message);
                }
            }
        }
        // Дополнительно очистим все уведомления типа device_maintenance
        try {
             await Notification.destroy({ where: { type: 'device_maintenance' }});
             console.log('[Module Notif Test Cleanup] Уведомления device_maintenance удалены.');
        } catch (e) { console.warn("[Module Notif Test Cleanup] Ошибка очистки уведомлений:", e.message); }
    });

    it('should trigger a device_maintenance notification after several getStatus calls', async function() {
        this.timeout(25000); // Таймаут для теста
        expect(ventilationDeviceId, "ID тестовой вентиляции не установлен").to.exist;

        const commandData = { command_type: 'getStatus' };
        const statusCalls = 4; // Вызываем больше, чем порог (3) в модуле

        console.log(`[Module Notif Test] Выполнение ${statusCalls} запросов getStatus для ${ventilationDeviceId}...`);
        for (let i = 0; i < statusCalls; i++) {
            console.log(`[Module Notif Test] getStatus вызов ${i + 1}...`);
            const res = await axios.post(`${API_URL}/devices/${ventilationDeviceId}/commands`, commandData, getHeaders());
            expect(res.status, `getStatus вызов ${i + 1} вернул ошибку`).to.equal(200);
            await delay(1500); // Пауза между вызовами, чтобы воркер успел обработать
        }

        console.log(`[Module Notif Test] Ожидание обработки команд и создания уведомления...`);
        await delay(5000); // Дополнительное ожидание

        console.log(`[Module Notif Test] Проверка наличия уведомления через API...`);
        const notifRes = await axios.get(`${API_URL}/notifications?type=device_maintenance&level=warning`, getHeaders(ADMIN_KEY));

        if (notifRes.status !== 200) {
             console.error(`[Module Notif Test Error] Ошибка при получении уведомлений: Статус ${notifRes.status}`, notifRes.data);
        }
        expect(notifRes.status, "Запрос списка уведомлений должен вернуть 200").to.equal(200);
        expect(notifRes.data.total, "Должно быть найдено ровно одно уведомление 'device_maintenance'/'warning'").to.equal(1);
        expect(notifRes.data.notifications).to.be.an('array').with.lengthOf(1);

        const notification = notifRes.data.notifications[0];
        expect(notification.message).to.include(`Требуется замена фильтра для устройства вентиляции "${deviceName}"`);
        expect(notification.related_entity_id).to.equal(ventilationDeviceId);
        expect(notification.related_entity_type).to.equal('device');
        expect(notification.is_read).to.be.false;

        console.log(`[Module Notif Test] Уведомление успешно найдено: ID=${notification.id}`);

        // Попытка вызвать getStatus еще раз - дубликат НЕ должен создаться
        console.log(`[Module Notif Test] Повторный вызов getStatus для проверки дубликата...`);
        await axios.post(`${API_URL}/devices/${ventilationDeviceId}/commands`, commandData, getHeaders());
        await delay(3000); // Ожидание

        const notifResAfter = await axios.get(`${API_URL}/notifications?type=device_maintenance&level=warning&is_read=false`, getHeaders(ADMIN_KEY));
        expect(notifResAfter.status).to.equal(200);
        expect(notifResAfter.data.total).to.equal(1, "Количество непрочитанных уведомлений не должно было измениться");
    });
});