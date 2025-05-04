// test/userManagement.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');
const { User } = require('../src/models');
const { Op } = require('sequelize');

const API_URL = 'http://localhost:3000/api';
const ADMIN_API_URL = `${API_URL}/admin/users`; // Базовый URL для управления пользователями

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
    const apiKeysEnv = process.env.API_KEYS;
    const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
    if (!apiKeysEnv) {
        console.warn('WARN [userManagement.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
    console.log(`[userManagement.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}..., Management: ${keys.management.substring(0, 4)}..., ReadOnly: ${keys.read_only.substring(0, 4)}...`);
    return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();
// ---

function getHeaders(apiKey) {
    return {
        headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
        validateStatus: () => true // Принимаем все статусы ответа
    };
}

describe('User Management API (/api/admin/users)', function() {
    this.timeout(20000);
    let createdUserId = null;
    const testUsernameBase = `mgmt_test_${Date.now()}`;
    const testPassword = "securepassword";

    // Очистка перед всеми тестами
    before(async () => {
         console.log("[User Mgmt Test Setup] Очистка тестовых пользователей...");
         try {
            await User.destroy({ where: { username: { [Op.startsWith]: 'mgmt_test_' } } });
         } catch (e) { console.error("Ошибка очистки:", e.message); }
    });

    // Очистка после каждого теста
    afterEach(async () => {
        if (createdUserId) {
            try {
                await axios.delete(`${ADMIN_API_URL}/${createdUserId}`, getHeaders(ADMIN_KEY));
            } catch (e) {
                // Игнорируем 404, если уже удален
                if (!e.response || e.response.status !== 404) {
                    console.warn(`[User Mgmt Test Cleanup] Ошибка удаления пользователя ${createdUserId}:`, e.message);
                }
            }
            createdUserId = null;
        }
    });

    // --- Тесты прав доступа ---
    it('should DENY access to GET /users with management key', async () => {
        const res = await axios.get(ADMIN_API_URL, getHeaders(MANAGEMENT_KEY));
        expect(res.status).to.equal(403);
    });

    it('should DENY access to POST /users with management key', async () => {
        const userData = { username: `${testUsernameBase}_mgmt_fail`, password: testPassword, role: 'read_only' };
        const res = await axios.post(ADMIN_API_URL, userData, getHeaders(MANAGEMENT_KEY));
        expect(res.status).to.equal(403);
    });

    it('should DENY access to GET /users with read_only key', async () => {
        const res = await axios.get(ADMIN_API_URL, getHeaders(READ_ONLY_KEY));
        expect(res.status).to.equal(403);
    });

    // --- Тесты CRUD с ADMIN_KEY ---
    it('should GET list of users with admin key', async () => {
        const res = await axios.get(ADMIN_API_URL, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data).to.be.an('array');
    });

    it('should POST and create a new user with admin key', async () => {
        const username = `${testUsernameBase}_create`;
        const userData = { username: username, password: testPassword, role: 'management', is_active: true };
        const res = await axios.post(ADMIN_API_URL, userData, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(201);
        expect(res.data).to.have.property('id');
        createdUserId = res.data.id; // Сохраняем для очистки
        expect(res.data.username).to.equal(username);
        expect(res.data.role).to.equal('management');
        expect(res.data.is_active).to.be.true;
        expect(res.data).to.not.have.property('passwordHash'); // Проверяем отсутствие хеша в ответе
    });

    it('should GET a specific user by ID with admin key', async () => {
        // Создаем пользователя для теста
        const username = `${testUsernameBase}_get`;
        const createRes = await axios.post(ADMIN_API_URL, { username, password: testPassword }, getHeaders(ADMIN_KEY));
        createdUserId = createRes.data.id;

        const res = await axios.get(`${ADMIN_API_URL}/${createdUserId}`, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.id).to.equal(createdUserId);
        expect(res.data.username).to.equal(username);
        expect(res.data).to.not.have.property('passwordHash');
    });

    it('should PATCH and update user role and status with admin key', async () => {
        const username = `${testUsernameBase}_patch`;
        const createRes = await axios.post(ADMIN_API_URL, { username, password: testPassword, role: 'read_only', is_active: true }, getHeaders(ADMIN_KEY));
        createdUserId = createRes.data.id;

        const updates = { role: 'management', is_active: false };
        const res = await axios.patch(`${ADMIN_API_URL}/${createdUserId}`, updates, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(200);
        expect(res.data.role).to.equal('management');
        expect(res.data.is_active).to.be.false;
    });

    it('should PATCH and change user password with admin key', async () => {
         const username = `${testUsernameBase}_pass`;
         const createRes = await axios.post(ADMIN_API_URL, { username, password: testPassword }, getHeaders(ADMIN_KEY));
         createdUserId = createRes.data.id;

         const newPassword = "newSecurePassword123";
         const res = await axios.patch(`${ADMIN_API_URL}/${createdUserId}/password`, { newPassword }, getHeaders(ADMIN_KEY));
         expect(res.status).to.equal(200);
         expect(res.data.message).to.equal('Пароль успешно изменен.');

         // Проверяем, что старый пароль больше не работает (попытка логина)
         const loginResOld = await axios.post(`${API_URL}/auth/login`, { username, password: testPassword }, { validateStatus: () => true });
         expect(loginResOld.status).to.equal(401);

         // Проверяем, что новый пароль работает
         const loginResNew = await axios.post(`${API_URL}/auth/login`, { username, password: newPassword }, { validateStatus: () => true });
         expect(loginResNew.status).to.equal(200);
         expect(loginResNew.data).to.have.property('token');
    });

    it('should DELETE a user with admin key', async () => {
         const username = `${testUsernameBase}_delete`;
         const createRes = await axios.post(ADMIN_API_URL, { username, password: testPassword }, getHeaders(ADMIN_KEY));
         const userIdToDelete = createRes.data.id;

         const res = await axios.delete(`${ADMIN_API_URL}/${userIdToDelete}`, getHeaders(ADMIN_KEY));
         expect(res.status).to.equal(200);
         expect(res.data.message).to.equal('Пользователь успешно удален.');

         // Проверяем, что пользователь действительно удален
         const getRes = await axios.get(`${ADMIN_API_URL}/${userIdToDelete}`, getHeaders(ADMIN_KEY));
         expect(getRes.status).to.equal(404);
         createdUserId = null; // Пользователь удален, сбрасываем для afterEach
    });

    // --- Тесты валидации ---
    it('should return 400 when creating user with short password', async () => {
        const userData = { username: `${testUsernameBase}_shortpass`, password: '123', role: 'read_only' };
        const res = await axios.post(ADMIN_API_URL, userData, getHeaders(ADMIN_KEY));
        expect(res.status).to.equal(400);
        expect(res.data.errors[0].msg).to.include('Пароль должен содержать не менее 6 символов');
    });

    it('should return 409 when creating user with existing username', async () => {
        const username = `${testUsernameBase}_duplicate`;
         // Сначала создаем пользователя
        await axios.post(ADMIN_API_URL, { username, password: testPassword }, getHeaders(ADMIN_KEY));
         const user = await User.findOne({ where: { username }});
         createdUserId = user.id; // Сохраняем для очистки

         // Пытаемся создать еще раз с тем же именем
         const userData = { username, password: "anotherPassword" };
         const res = await axios.post(ADMIN_API_URL, userData, getHeaders(ADMIN_KEY));
         expect(res.status).to.equal(409);
         expect(res.data.message).to.equal('Пользователь с таким именем уже существует.');
    });

    it('should return 404 when getting non-existent user', async () => {
         const fakeId = uuidv4();
         const res = await axios.get(`${ADMIN_API_URL}/${fakeId}`, getHeaders(ADMIN_KEY));
         expect(res.status).to.equal(404);
    });

     it('should return 404 when deleting non-existent user', async () => {
         const fakeId = uuidv4();
         const res = await axios.delete(`${ADMIN_API_URL}/${fakeId}`, getHeaders(ADMIN_KEY));
         expect(res.status).to.equal(404);
     });

});