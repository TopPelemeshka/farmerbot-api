// test/photos.test.js
require('dotenv').config(); // Загружаем переменные из .env
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [photos.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[photos.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

function getHeaders(apiKey = ADMIN_KEY) { // Используем ADMIN_KEY по умолчанию
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

// Копируем вспомогательную функцию из otherDevices.test.js
async function findOperationInHistoryWithRetry(deviceId, commandId, maxRetries = 8, initialDelayMs = 1000, retryDelayMs = 2000) {
    console.log(`[Test Helper Photo] Ищем операцию с command_id=${commandId} для устройства ${deviceId}...`);
    await new Promise(resolve => setTimeout(resolve, initialDelayMs));
    for (let i = 0; i < maxRetries; i++) {
        console.log(`[Test Helper Photo] Попытка ${i + 1}/${maxRetries} для поиска ${commandId}`);
        try {
            const historyRes = await axios.get(`${API_URL}/devices/${deviceId}/history?limit=50`, getHeaders()); // Используем getHeaders()
            if (historyRes.status === 200 && historyRes.data.operations) {
                console.log(`[Test Helper Photo] Попытка ${i + 1}: Получено ${historyRes.data.operations.length} записей истории.`);
                 const foundIds = historyRes.data.operations.map(op => op.command_id).filter(id => id != null).join(', ') || 'нет валидных ID';
                 console.log(`[Test Helper Photo] Попытка ${i + 1}: Найденные ID: [${foundIds}]`);

                const operation = historyRes.data.operations.find(op => op.command_id === commandId);
                if (operation) {
                    console.log(`[Test Helper Photo] Операция ${commandId} НАЙДЕНА на попытке ${i + 1}.`);
                    return operation;
                }
            } else {
                 console.warn(`[Test Helper Photo] Не удалось получить историю на попытке ${i+1}: статус ${historyRes.status}`);
            }
        } catch (error) {
             console.warn(`[Test Helper Photo] Ошибка при получении истории (попытка ${i + 1}): ${error.response?.status || error.message}`);
        }
        if (i < maxRetries - 1) {
             console.log(`[Test Helper Photo] Повтор через ${retryDelayMs} мс...`);
             await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        }
    }
    console.error(`[Test Helper Photo] Операция ${commandId} НЕ НАЙДЕНА после ${maxRetries} попыток.`);
    return null;
}

// --- Функция prepareTestFile остается без изменений ---
function prepareTestFile() {
    const testDir = path.join(process.cwd(), 'test');
    const photoTestPath = path.join(testDir, 'photo.test.jpg');
    if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });
    if (!fs.existsSync(photoTestPath)) {
         const validJpegData = Buffer.from([0xFF, 0xD8, /* ... (остальные байты) ... */ 0xFF, 0xD9]);
         fs.writeFileSync(photoTestPath, validJpegData);
         console.log(`Создан базовый тестовый файл JPEG: ${photoTestPath}`);
    }
}

describe('Photos API', function() {
  this.timeout(40000); // Общий таймаут

  let cameraDevice = null;
  let createdPhotoId = null;

  before(async function() {
    this.timeout(25000);
    try {
      prepareTestFile();
      process.env.NODE_ENV = 'test';
      process.env.TESTING = 'true';

      const deviceData = { type: 'camera', name: `Test Camera Photos ${Date.now()}`, location: 'Test Location', module: 'test_camera_basic', interface_type: 'USB', interface_config: { deviceIndex: 0, resolution: '640x480', quality: 85, delay: 1 }}; // Используем test_camera_basic

      // Очистка старых устройств и данных
       try {
          const getRes = await axios.get(`${API_URL}/devices`, getHeaders()); // Используем getHeaders()
          const oldDevices = getRes.data.filter(d => d.name.startsWith('Test Camera Photos'));
          if (oldDevices.length > 0) {
              console.log(`Найдены старые тестовые камеры (${oldDevices.length}), удаляем...`);
              await Promise.all(oldDevices.map(dev => axios.delete(`${API_URL}/devices/${dev.id}`, getHeaders()))); // Используем getHeaders()
          }
           console.log("Очистка таблиц Photos и OperationHistory...");
           await axios.post(`${API_URL}/test/clear-photos`, {}, getHeaders()); // Используем getHeaders()
           await axios.post(`${API_URL}/test/clear-history`, {}, getHeaders()); // Используем getHeaders()
           console.log("Таблицы Photos и OperationHistory очищены.");
      } catch(e) {
            console.warn("Не удалось проверить/удалить старое устройство или очистить таблицы:", e.response?.data?.message || e.message);
      }

      const response = await axios.post(`${API_URL}/devices`, deviceData, getHeaders()); // Используем getHeaders()
      expect(response.status).to.equal(201);
      cameraDevice = response.data;
      console.log(`Создана тестовая камера с ID: ${cameraDevice.id}`);

      const activateRes = await axios.patch(`${API_URL}/devices/${cameraDevice.id}/activate`, {}, getHeaders()); // Используем getHeaders()
      expect(activateRes.status).to.equal(200);
      console.log('Тестовая камера активирована');
      await new Promise(resolve => setTimeout(resolve, 500));
    } catch (error) {
      console.error('Критическая ошибка при настройке тестов:', error.message);
      cameraDevice = null;
      throw error;
    }
  });

  after(async function() {
    this.timeout(15000);
    console.log('[Cleanup] Ожидание перед удалением...');
    await new Promise(resolve => setTimeout(resolve, 2000));
    try {
      // Сначала удаляем фото, если ID был сохранен
      if (createdPhotoId) {
           try {
                await axios.delete(`${API_URL}/photos/${createdPhotoId}`, getHeaders()); // Используем getHeaders()
                console.log(`Тестовое фото удалено: ${createdPhotoId}`);
           } catch (photoDeleteError){
               if (!photoDeleteError.response || photoDeleteError.response.status !== 404) {
                   console.warn(`Ошибка при удалении фото ${createdPhotoId}:`, photoDeleteError.message);
               }
           }
      }
      // Затем удаляем устройство
      if (cameraDevice && cameraDevice.id) {
        await axios.delete(`${API_URL}/devices/${cameraDevice.id}`, getHeaders()); // Используем getHeaders()
        console.log(`Тестовая камера удалена: ${cameraDevice.id}`);
      }
      delete process.env.NODE_ENV;
      delete process.env.TESTING;
      console.log('Тестовое окружение очищено');
    } catch (error) {
      console.error('Ошибка при очистке тестового окружения:', error.message);
    }
  });

  it('должен отправить команду получения фото и дождаться записи в историю', async function() {
    this.timeout(25000);
    expect(cameraDevice, "Тестовая камера не была создана").to.exist;

    const commandData = { command_type: 'getPhoto', parameters: {} };
    const commandId = uuidv4();
    const commandPayload = { ...commandData, command_id: commandId };

    console.log(`[Test getPhoto] Отправка команды с ID: ${commandId}`);
    const response = await axios.post(`${API_URL}/devices/${cameraDevice.id}/commands`, commandPayload, getHeaders());
    expect(response.status).to.equal(200);
    const returnedCommandId = response.data.command.command_id;
    console.log(`[Test getPhoto] API вернул command_id: ${returnedCommandId}`);

    const executedOp = await findOperationInHistoryWithRetry(cameraDevice.id, returnedCommandId, 10, 1500, 2000);

    expect(executedOp, `Операция getPhoto с command_id=${returnedCommandId} не найдена в истории`).to.exist;

    // --- ИЗМЕНЕНИЕ: Добавляем информативный вывод при ошибке ---
    if (!executedOp.success) {
        console.error(`[Test Error] Операция ${returnedCommandId} завершилась неудачно. Данные статуса:`, executedOp.status_data);
    }
    expect(executedOp.success, `Операция getPhoto ${returnedCommandId} должна быть успешной`).to.be.true;
    // --- КОНЕЦ ИЗМЕНЕНИЯ ---

    expect(executedOp.status_data, `status_data для ${returnedCommandId} не должен содержать ошибку`).to.not.have.property('error');
    expect(executedOp.status_data).to.have.property('photo_id');
    expect(executedOp.status_data).to.have.property('filename');
    createdPhotoId = executedOp.status_data.photo_id; // Сохраняем ID созданного фото
    console.log(`[Test getPhoto] Фото создано и записано в историю. Photo ID: ${createdPhotoId}`);
  });

  it('должен получить список фотографий для устройства (после создания)', async function() {
    expect(cameraDevice, "Тестовая камера не была создана").to.exist;
    expect(createdPhotoId, "Фотография не была создана в предыдущем тесте").to.be.a('string');
    await new Promise(resolve => setTimeout(resolve, 500));

    const response = await axios.get(`${API_URL}/devices/${cameraDevice.id}/photos`, getHeaders()); // Используем getHeaders()
    expect(response.status).to.equal(200);
    expect(response.data).to.have.property('photos').that.is.an('array');
    expect(response.data.photos.length).to.be.greaterThan(0, "Список фото не должен быть пустым");
    const foundPhoto = response.data.photos.find(p => p.id === createdPhotoId);
    expect(foundPhoto, `Созданное фото ${createdPhotoId} не найдено в списке для устройства`).to.exist;
  });

  it('должен получить список всех фотографий', async function() {
     expect(createdPhotoId, "Фотография не была создана").to.be.a('string');
     const response = await axios.get(`${API_URL}/photos`, getHeaders()); // Используем getHeaders()
     expect(response.status).to.equal(200);
     expect(response.data).to.have.property('photos').that.is.an('array');
     expect(response.data.photos.length).to.be.greaterThan(0);
     const foundPhoto = response.data.photos.find(p => p.id === createdPhotoId);
     expect(foundPhoto, `Созданное фото ${createdPhotoId} не найдено в общем списке`).to.exist;
  });

  it('должен получить метаданные фотографии по ID', async function() {
    expect(createdPhotoId, "Фотография не была создана").to.be.a('string');
    const response = await axios.get(`${API_URL}/photos/${createdPhotoId}`, getHeaders()); // Используем getHeaders()
    expect(response.status).to.equal(200);
    expect(response.data).to.have.property('id', createdPhotoId);
    expect(response.data).to.have.property('device');
    expect(response.data.device).to.have.property('id', cameraDevice.id);
    expect(response.data).to.have.property('metadata');
  });

  it('должен обновлять описание фотографии', async function() {
    expect(createdPhotoId, "Фотография не была создана").to.be.a('string');
    const description = `Обновленное описание ${Date.now()}`;
    const response = await axios.patch(`${API_URL}/photos/${createdPhotoId}/description`, { description }, getHeaders()); // Используем getHeaders()
    expect(response.status).to.equal(200);
    expect(response.data.photo).to.have.property('description', description);

    const checkRes = await axios.get(`${API_URL}/photos/${createdPhotoId}`, getHeaders()); // Используем getHeaders()
    expect(checkRes.data.description).to.equal(description);
  });

   it('должен отдавать файлы фото (view, medium, thumbnail)', async function() {
       this.timeout(10000);
       expect(createdPhotoId, "Фотография не была создана").to.be.a('string');

       const viewRes = await axios.get(`${API_URL}/photos/${createdPhotoId}/view`, { ...getHeaders(), responseType: 'arraybuffer' }); // Используем getHeaders()
       expect(viewRes.status).to.equal(200);
       expect(viewRes.headers['content-type']).to.equal('image/jpeg');
       expect(viewRes.data.byteLength).to.be.greaterThan(10); // Минимальный размер для тестового фото

       const mediumRes = await axios.get(`${API_URL}/photos/${createdPhotoId}/medium`, { ...getHeaders(), responseType: 'arraybuffer' }); // Используем getHeaders()
       expect(mediumRes.status).to.equal(200);
       expect(mediumRes.headers['content-type']).to.equal('image/jpeg');
       expect(mediumRes.data.byteLength).to.be.greaterThan(10);

       const thumbRes = await axios.get(`${API_URL}/photos/${createdPhotoId}/thumbnail`, { ...getHeaders(), responseType: 'arraybuffer' }); // Используем getHeaders()
       expect(thumbRes.status).to.equal(200);
       expect(thumbRes.headers['content-type']).to.equal('image/jpeg');
       expect(thumbRes.data.byteLength).to.be.greaterThan(10);
   });


  it('должен удалять фотографию', async function() {
    expect(createdPhotoId, "Фотография не была создана").to.be.a('string');
    const response = await axios.delete(`${API_URL}/photos/${createdPhotoId}`, getHeaders()); // Используем getHeaders()
    expect(response.status).to.equal(200);

    try {
      await axios.get(`${API_URL}/photos/${createdPhotoId}`, getHeaders()); // Используем getHeaders()
      throw new Error('Фото должно быть удалено');
    } catch (error) {
      expect(error.response.status).to.equal(404);
    }
    createdPhotoId = null; // Сбрасываем ID
  });

});