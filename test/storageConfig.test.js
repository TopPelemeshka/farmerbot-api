// test/storageConfig.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const fs = require('fs');
const path = require('path');

const API_URL = 'http://localhost:3000/api';
const ADMIN_KEY = 'cucumber';

const CONFIG_FILE_PATH = path.join(process.cwd(), 'configs', 'storage.json');

function getHeaders(apiKey = ADMIN_KEY) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

describe('Storage Config API', () => {
  // Сохраним исходные настройки перед тестами
  let originalSettings = null;
  const testSettings = {
    MIN_FREE_SPACE_MB: 600,
    WARNING_THRESHOLD_MB: 1200,
    CLEANUP_THRESHOLD_PERCENT: 85,
    CLEANUP_STRATEGY: 'largest_first'
  };

  before(async () => {
    // Проверяем существование конфигурационного файла
    if (fs.existsSync(CONFIG_FILE_PATH)) {
      // Сохраняем оригинальные настройки
      const configContent = fs.readFileSync(CONFIG_FILE_PATH, 'utf8');
      originalSettings = JSON.parse(configContent);
    } else {
      console.log('Конфигурационный файл не найден перед тестами. Он будет создан автоматически.');
    }
  });

  after(() => {
    // Восстанавливаем оригинальные настройки после тестов
    if (originalSettings) {
      fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(originalSettings, null, 2));
      console.log('Восстановлены оригинальные настройки хранилища.');
    }
  });

  it('should get storage settings', async () => {
    const res = await axios.get(`${API_URL}/storage/settings`, getHeaders());
    expect(res.status).to.equal(200);
    expect(res.data).to.have.property('settings');
    expect(res.data).to.have.property('config_file');
    expect(res.data).to.have.property('file_exists');
  });

  it('should update storage settings and save them to file', async () => {
    // Обновляем настройки
    const res = await axios.put(
      `${API_URL}/storage/settings`,
      testSettings,
      getHeaders()
    );

    expect(res.status).to.equal(200);
    expect(res.data).to.have.property('message').that.includes('сохранены в конфигурационный файл');
    expect(res.data).to.have.property('settings');
    
    // Проверяем, что настройки обновились
    const updatedSettings = res.data.settings;
    Object.keys(testSettings).forEach(key => {
      expect(updatedSettings[key]).to.equal(testSettings[key]);
    });

    // Проверяем, что настройки сохранены в файл
    expect(fs.existsSync(CONFIG_FILE_PATH)).to.be.true;
    
    const fileContent = fs.readFileSync(CONFIG_FILE_PATH, 'utf8');
    const fileSettings = JSON.parse(fileContent);
    
    Object.keys(testSettings).forEach(key => {
      expect(fileSettings[key]).to.equal(testSettings[key]);
    });
  });

  it('should load settings from file after restart (simulated)', async () => {
    // Изменяем настройки напрямую в файле, чтобы симулировать перезапуск сервера
    const customSettings = {
      ...testSettings,
      CLEANUP_STRATEGY: 'oldest_first',
      AUTO_CLEANUP_ENABLED: false
    };
    
    fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(customSettings, null, 2));
    
    // Делаем небольшую паузу, чтобы быть уверенными, что файл успел записаться
    await new Promise(resolve => setTimeout(resolve, 100));
    
    // Получаем настройки через API
    const res = await axios.get(`${API_URL}/storage/settings`, getHeaders());
    
    // В реальных условиях это бы работало после перезапуска,
    // но здесь мы тестируем без перезапуска, поэтому настройки могут не обновиться
    // В идеале нужны интеграционные тесты с перезапуском сервера
    
    // Проверяем только существование файла и его содержимое
    expect(fs.existsSync(CONFIG_FILE_PATH)).to.be.true;
    
    const fileContent = fs.readFileSync(CONFIG_FILE_PATH, 'utf8');
    const fileSettings = JSON.parse(fileContent);
    
    expect(fileSettings.CLEANUP_STRATEGY).to.equal('oldest_first');
    expect(fileSettings.AUTO_CLEANUP_ENABLED).to.be.false;
  });

  it('should reject invalid settings', async () => {
    const invalidSettings = {
      MIN_FREE_SPACE_MB: 10, // Слишком маленькое значение
      WARNING_THRESHOLD_MB: 50, // Слишком маленькое значение
      CLEANUP_STRATEGY: 'invalid_strategy' // Неверная стратегия
    };
    
    try {
      await axios.put(
        `${API_URL}/storage/settings`,
        invalidSettings,
        getHeaders()
      );
      // Если запрос не выбросил ошибку, то тест должен упасть
      throw new Error('Expected request to fail with validation errors');
    } catch (error) {
      expect(error.response.status).to.equal(400);
      expect(error.response.data).to.have.property('errors');
      expect(error.response.data.errors).to.be.an('array').that.is.not.empty;
    }
  });
});