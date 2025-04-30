// test/adminKeys.test.js
require('dotenv').config(); // Загружаем переменные из .env
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [adminKeys.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
   // Логгирование используемых ключей (частично)
   console.log(`[adminKeys.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}..., Management: ${keys.management.substring(0, 4)}..., ReadOnly: ${keys.read_only.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY, read_only: READ_ONLY_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---


// Функция для получения заголовков с API-ключом
function getHeaders(apiKey) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

describe('Admin Keys Management', () => {
  // Массив для хранения ключей, созданных во время тестов
  let createdKeys = [];

  // Генерация уникального ключа для тестов
  const generateTestKey = () => `testkey-${Date.now()}`;

  // Тест: Получение списка всех ключей с admin ключом
  it('should list all keys with admin key', async () => {
    const res = await axios.get(`${API_URL}/keys`, getHeaders(ADMIN_KEY)); // Используем переменную
    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('array');
    // Дополнительная проверка наличия предопределенных ключей
    const keys = res.data.map(key => key.key);
    expect(keys).to.include.members([ADMIN_KEY, READ_ONLY_KEY, MANAGEMENT_KEY]); // Сравниваем с переменными
  });

  // Тест: Получение списка ключей с read_only ключом (должно возвращать 403)
  it('should not list keys with read_only key', async () => {
    try {
      await axios.get(`${API_URL}/keys`, getHeaders(READ_ONLY_KEY)); // Используем переменную
      throw new Error('Request should have failed with 403');
    } catch (error) {
      expect(error.response.status).to.equal(403);
      expect(error.response.data).to.have.property('message', 'Недостаточно прав для данного действия.');
    }
  });

  // Тест: Получение списка ключей с management ключом (должно возвращать 403)
  it('should not list keys with management key', async () => {
    try {
      await axios.get(`${API_URL}/keys`, getHeaders(MANAGEMENT_KEY)); // Используем переменную
      throw new Error('Request should have failed with 403');
    } catch (error) {
      expect(error.response.status).to.equal(403);
      expect(error.response.data).to.have.property('message', 'Недостаточно прав для данного действия.');
    }
  });

  // Тест: Создание нового ключа с admin ключом
  it('should create a new key with admin key', async () => {
    const newKey = generateTestKey();
    const data = {
      key: newKey,
      description: 'Test key created by admin',
      role: 'read_only',
    };

    const res = await axios.post(`${API_URL}/keys`, data, getHeaders(ADMIN_KEY)); // Используем переменную
    expect(res.status).to.equal(201);
    expect(res.data).to.have.property('message', 'Ключ создан.');
    expect(res.data.apiKey).to.have.property('key', newKey);
    expect(res.data.apiKey).to.have.property('role', 'read_only');

    // Добавляем созданный ключ в массив для последующего удаления
    createdKeys.push(newKey);
  });

  // Тест: Попытка создания ключа с read_only ключом (должно возвращать 403)
  it('should not create a new key with read_only key', async () => {
    const data = {
      key: `read-only-attempt-${Date.now()}`,
      description: 'Should fail',
      role: 'read_only',
    };
    try {
      await axios.post(`${API_URL}/keys`, data, getHeaders(READ_ONLY_KEY)); // Используем переменную
      throw new Error('Request should have failed with 403');
    } catch (error) {
      expect(error.response.status).to.equal(403);
      expect(error.response.data).to.have.property('message', 'Недостаточно прав для данного действия.');
    }
  });

  // Тест: Попытка создания ключа с management ключом (должно возвращать 403)
  it('should not create a new key with management key', async () => {
    const data = {
      key: `management-attempt-${Date.now()}`,
      description: 'Should fail',
      role: 'read_only',
    };
    try {
      await axios.post(`${API_URL}/keys`, data, getHeaders(MANAGEMENT_KEY)); // Используем переменную
      throw new Error('Request should have failed with 403');
    } catch (error) {
      expect(error.response.status).to.equal(403);
      expect(error.response.data).to.have.property('message', 'Недостаточно прав для данного действия.');
    }
  });

  // Тест: Изменение роли существующего ключа с admin ключом
  it('should change role of existing key with admin key', async () => {
    // Убедимся, что есть ключ для обновления
    if (createdKeys.length === 0) {
        const keyToCreate = generateTestKey();
        await axios.post(`${API_URL}/keys`, { key: keyToCreate, role: 'read_only' }, getHeaders(ADMIN_KEY));
        createdKeys.push(keyToCreate);
    }
    const keyToUpdate = createdKeys[0];
    const data = {
      role: 'management',
    };

    const res = await axios.patch(`${API_URL}/keys/${keyToUpdate}`, data, getHeaders(ADMIN_KEY)); // Используем переменную
    expect(res.status).to.equal(200);
    expect(res.data).to.have.property('message', 'Роль ключа обновлена.');
    expect(res.data.apiKey).to.have.property('role', 'management');
  });

  // Тест: Попытка изменения роли ключа с read_only ключом (должно возвращать 403)
  it('should not change role of existing key with read_only key', async () => {
    if (createdKeys.length === 0) this.skip(); // Пропустить, если нет ключей
    const keyToUpdate = createdKeys[0];
    const data = {
      role: 'admin',
    };
    try {
      await axios.patch(`${API_URL}/keys/${keyToUpdate}`, data, getHeaders(READ_ONLY_KEY)); // Используем переменную
      throw new Error('Request should have failed with 403');
    } catch (error) {
      expect(error.response.status).to.equal(403);
      expect(error.response.data).to.have.property('message', 'Недостаточно прав для данного действия.');
    }
  });

  // Тест: Попытка изменения роли ключа с management ключом (должно возвращать 403)
  it('should not change role of existing key with management key', async () => {
    if (createdKeys.length === 0) this.skip(); // Пропустить, если нет ключей
    const keyToUpdate = createdKeys[0];
    const data = {
      role: 'admin',
    };
    try {
      await axios.patch(`${API_URL}/keys/${keyToUpdate}`, data, getHeaders(MANAGEMENT_KEY)); // Используем переменную
      throw new Error('Request should have failed with 403');
    } catch (error) {
      expect(error.response.status).to.equal(403);
      expect(error.response.data).to.have.property('message', 'Недостаточно прав для данного действия.');
    }
  });

  // Тест: Удаление существующего ключа с admin ключом
  it('should delete a key with admin key', async () => {
    // Убедимся, что есть ключ для удаления
    if (createdKeys.length === 0) {
        const keyToCreate = generateTestKey();
        await axios.post(`${API_URL}/keys`, { key: keyToCreate, role: 'read_only' }, getHeaders(ADMIN_KEY));
        createdKeys.push(keyToCreate);
    }
    const keyToDelete = createdKeys[0];

    const res = await axios.delete(`${API_URL}/keys/${keyToDelete}`, getHeaders(ADMIN_KEY)); // Используем переменную
    expect(res.status).to.equal(200);
    expect(res.data).to.have.property('message', 'Ключ удалён.');

    // Удаляем ключ из массива, так как он уже удалён
    createdKeys = createdKeys.filter(k => k !== keyToDelete);
  });

  // Тест: Попытка удаления ключа с read_only ключом (должно возвращать 403)
  it('should not delete a key with read_only key', async () => {
    const keyToDelete = generateTestKey(); // Создаём временный ключ для теста
    const data = {
      key: keyToDelete,
      description: 'Temporary key for delete test',
      role: 'read_only',
    };

    // Создаём временный ключ через admin
    await axios.post(`${API_URL}/keys`, data, getHeaders(ADMIN_KEY));
    createdKeys.push(keyToDelete); // Добавляем в массив для очистки

    try {
      await axios.delete(`${API_URL}/keys/${keyToDelete}`, getHeaders(READ_ONLY_KEY)); // Используем переменную
      throw new Error('Request should have failed with 403');
    } catch (error) {
      expect(error.response.status).to.equal(403);
      expect(error.response.data).to.have.property('message', 'Недостаточно прав для данного действия.');
    }
  });

  // Тест: Попытка удаления ключа с management ключом (должно возвращать 403)
  it('should not delete a key with management key', async () => {
    const keyToDelete = generateTestKey(); // Создаём временный ключ для теста
    const data = {
      key: keyToDelete,
      description: 'Temporary key for delete test',
      role: 'read_only',
    };

    // Создаём временный ключ через admin
    await axios.post(`${API_URL}/keys`, data, getHeaders(ADMIN_KEY));
    createdKeys.push(keyToDelete); // Добавляем в массив для очистки

    try {
      await axios.delete(`${API_URL}/keys/${keyToDelete}`, getHeaders(MANAGEMENT_KEY)); // Используем переменную
      throw new Error('Request should have failed with 403');
    } catch (error) {
      expect(error.response.status).to.equal(403);
      expect(error.response.data).to.have.property('message', 'Недостаточно прав для данного действия.');
    }
  });

  // Очистка после всех тестов: удаляем все созданные ключи
  after(async () => {
    for (const key of createdKeys) {
      try {
        await axios.delete(`${API_URL}/keys/${key}`, getHeaders(ADMIN_KEY)); // Используем переменную
        console.log(`Ключ ${key} успешно удалён.`);
      } catch (error) {
         // Игнорируем 404, если ключ уже удален
        if (!error.response || error.response.status !== 404) {
            console.warn(`Не удалось удалить ключ ${key}:`, error.response ? error.response.data : error.message);
        }
      }
    }
    createdKeys = []; // Очищаем массив после удаления
  });
});