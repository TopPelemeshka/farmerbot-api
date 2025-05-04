// test/auth.backend.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { User } = require('../src/models'); // Импортируем модель для создания тестового пользователя

const API_URL = 'http://localhost:3000/api';
const TEST_USERNAME = `testuser_${Date.now()}`;
const TEST_PASSWORD = 'testpassword123';
let createdTestUserId = null;

describe('Backend Authentication API (/api/auth)', function() {
    this.timeout(15000);

    // Создаем пользователя перед тестами
    before(async () => {
        try {
            const user = await User.create({
                username: TEST_USERNAME,
                passwordHash: TEST_PASSWORD, // Пароль захешируется хуком
                role: 'management',
                is_active: true,
            });
            createdTestUserId = user.id;
            console.log(`[Auth Test Setup] Тестовый пользователь создан: ${TEST_USERNAME}`);
        } catch (error) {
            console.error("[Auth Test Setup] Ошибка создания тестового пользователя:", error.message);
            // Попытка найти пользователя, если он уже существует
            const existingUser = await User.findOne({ where: { username: TEST_USERNAME } });
            if (existingUser) {
                createdTestUserId = existingUser.id;
                console.log(`[Auth Test Setup] Используется существующий пользователь: ${TEST_USERNAME}`);
                // Убедимся, что он активен
                await existingUser.update({ is_active: true, passwordHash: TEST_PASSWORD }); // Сбросим пароль и активность
            } else {
                throw new Error("Не удалось создать или найти тестового пользователя.");
            }
        }
    });

    // Удаляем пользователя после тестов
    after(async () => {
        if (createdTestUserId) {
            try {
                await User.destroy({ where: { id: createdTestUserId } });
                console.log(`[Auth Test Cleanup] Тестовый пользователь удален: ${TEST_USERNAME}`);
            } catch (error) {
                console.error("[Auth Test Cleanup] Ошибка удаления тестового пользователя:", error.message);
            }
        }
    });

    it('should successfully login with correct credentials', async () => {
        const loginData = { username: TEST_USERNAME, password: TEST_PASSWORD };
        const res = await axios.post(`${API_URL}/auth/login`, loginData, { validateStatus: () => true });
        expect(res.status).to.equal(200);
        expect(res.data).to.have.property('token');
        expect(res.data).to.have.property('user');
        expect(res.data.user.username).to.equal(TEST_USERNAME);
        expect(res.data.user.role).to.equal('management');
    });

    it('should fail login with incorrect password', async () => {
        const loginData = { username: TEST_USERNAME, password: 'wrongpassword' };
        const res = await axios.post(`${API_URL}/auth/login`, loginData, { validateStatus: () => true });
        expect(res.status).to.equal(401);
        expect(res.data.message).to.equal('Неверное имя пользователя или пароль.');
    });

    it('should fail login with non-existent username', async () => {
        const loginData = { username: 'nonexistentuser', password: 'anypassword' };
        const res = await axios.post(`${API_URL}/auth/login`, loginData, { validateStatus: () => true });
        expect(res.status).to.equal(401);
        expect(res.data.message).to.equal('Неверное имя пользователя или пароль.');
    });

    it('should fail login for inactive user', async () => {
        // Деактивируем пользователя
        await User.update({ is_active: false }, { where: { id: createdTestUserId } });

        const loginData = { username: TEST_USERNAME, password: TEST_PASSWORD };
        const res = await axios.post(`${API_URL}/auth/login`, loginData, { validateStatus: () => true });
        expect(res.status).to.equal(401);
        expect(res.data.message).to.equal('Учетная запись пользователя неактивна.');

        // Активируем обратно для других тестов
        await User.update({ is_active: true }, { where: { id: createdTestUserId } });
    });

    it('should fail login with missing username', async () => {
        const loginData = { password: TEST_PASSWORD };
        const res = await axios.post(`${API_URL}/auth/login`, loginData, { validateStatus: () => true });
        expect(res.status).to.equal(400);
        expect(res.data).to.have.property('errors').that.is.an('array').with.lengthOf(1);
        expect(res.data.errors[0].msg).to.equal('Имя пользователя обязательно.');
        expect(res.data.errors[0].path).to.equal('username');
    });

    it('should fail login with missing password', async () => {
        const loginData = { username: TEST_USERNAME };
        const res = await axios.post(`${API_URL}/auth/login`, loginData, { validateStatus: () => true });
        expect(res.status).to.equal(400);
        expect(res.data).to.have.property('errors').that.is.an('array').with.lengthOf(1);
        expect(res.data.errors[0].msg).to.equal('Пароль обязателен.');
        expect(res.data.errors[0].path).to.equal('password');
    });

    // Опционально: тест для /validate-token
     it('should validate a valid JWT token', async () => {
         // Сначала логинимся, чтобы получить токен
         const loginRes = await axios.post(`${API_URL}/auth/login`, { username: TEST_USERNAME, password: TEST_PASSWORD });
         const token = loginRes.data.token;

         const headers = { headers: { 'Authorization': `Bearer ${token}` } };
         const validateRes = await axios.post(`${API_URL}/auth/validate-token`, {}, headers);
         expect(validateRes.status).to.equal(200);
         expect(validateRes.data.userId).to.equal(createdTestUserId);
         expect(validateRes.data.username).to.equal(TEST_USERNAME);
         expect(validateRes.data.role).to.equal('management');
     });

     it('should reject an invalid JWT token', async () => {
         const headers = { headers: { 'Authorization': `Bearer invalid.token.string` } };
          try {
             await axios.post(`${API_URL}/auth/validate-token`, {}, headers);
             throw new Error("Request should have failed with 401");
         } catch (error) {
             expect(error.response.status).to.equal(401);
             expect(error.response.data.message).to.equal('Невалидный или истекший токен.');
         }
     });

     it('should reject a missing JWT token', async () => {
          try {
             await axios.post(`${API_URL}/auth/validate-token`, {});
             throw new Error("Request should have failed with 401");
         } catch (error) {
             expect(error.response.status).to.equal(401);
             expect(error.response.data.message).to.equal('Отсутствует или неверный формат токена авторизации.');
         }
     });
});