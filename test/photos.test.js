// test/photos.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid'); // Импортируем uuid

const API_URL = 'http://localhost:3000/api';
const API_KEY = 'cucumber'; // Admin ключ

function getHeaders(apiKey = API_KEY) { // Указываем ключ по умолчанию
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
            const historyRes = await axios.get(`${API_URL}/devices/${deviceId}/history?limit=50`, getHeaders());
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
function prepareTestFile() { /* ... */ }

describe('Photos API', function() {
  this.timeout(40000); // Увеличим общий таймаут для всех тестов

  let cameraDevice = null; // Инициализируем null
  let createdPhotoId = null; // Используем другое имя, чтобы не путать с photoId из scope

  before(async function() {
    this.timeout(25000); // Таймаут для before
    try {
      prepareTestFile();
      process.env.NODE_ENV = 'test';
      process.env.TESTING = 'true';

      const deviceData = { type: 'camera', name: `Test Camera ${Date.now()}`, location: 'Test Location', module: 'usbWebcam', interface_type: 'USB', interface_config: { deviceIndex: 0, resolution: '640x480', quality: 85, delay: 1 }}; // Уменьшим задержку

      // Очистка старых устройств
       try {
          const getRes = await axios.get(`${API_URL}/devices`, getHeaders());
          const oldDevices = getRes.data.filter(d => d.name.startsWith('Test Camera'));
          if (oldDevices.length > 0) {
              console.log(`Найдены старые тестовые камеры (${oldDevices.length}), удаляем...`);
              await Promise.all(oldDevices.map(dev => axios.delete(`${API_URL}/devices/${dev.id}`, getHeaders())));
          }
           // Очищаем Photos и OperationHistory
           console.log("Очистка таблиц Photos и OperationHistory...");
           await axios.post(`${API_URL}/test/clear-photos`, {}, getHeaders()); // Предполагаемый endpoint
           await axios.post(`${API_URL}/test/clear-history`, {}, getHeaders()); // Предполагаемый endpoint
           console.log("Таблицы Photos и OperationHistory очищены.");

      } catch(e) {
            console.warn("Не удалось проверить/удалить старое устройство или очистить таблицы:", e.response?.data?.message || e.message);
      }


      const response = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
      expect(response.status).to.equal(201);
      cameraDevice = response.data;
      console.log(`Создана тестовая камера с ID: ${cameraDevice.id}`);

      const activateRes = await axios.patch(`${API_URL}/devices/${cameraDevice.id}/activate`, {}, getHeaders());
      expect(activateRes.status).to.equal(200);
      console.log('Тестовая камера активирована');
      await new Promise(resolve => setTimeout(resolve, 500));
    } catch (error) {
      console.error('Критическая ошибка при настройке тестов:', error.message);
      cameraDevice = null; // Убедимся, что device = null в случае ошибки
      throw error;
    }
  });

  after(async function() {
    this.timeout(15000); // Таймаут для after
    try {
      // Сначала удаляем фото, если ID был сохранен
      if (createdPhotoId) {
           try {
                await axios.delete(`${API_URL}/photos/${createdPhotoId}`, getHeaders());
                console.log(`Тестовое фото удалено: ${createdPhotoId}`);
           } catch (photoDeleteError){
               // Игнорируем, если фото уже нет
               if (!photoDeleteError.response || photoDeleteError.response.status !== 404) {
                   console.warn(`Ошибка при удалении фото ${createdPhotoId}:`, photoDeleteError.message);
               }
           }
      }
      // Затем удаляем устройство
      if (cameraDevice && cameraDevice.id) {
        await axios.delete(`${API_URL}/devices/${cameraDevice.id}`, getHeaders());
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
    this.timeout(25000); // Увеличим таймаут для ожидания
    expect(cameraDevice, "Тестовая камера не была создана в before hook").to.exist;

    const commandData = { command_type: 'getPhoto', parameters: {} };
    const commandId = uuidv4();
    const commandPayload = { ...commandData, command_id: commandId };

    console.log(`[Test getPhoto] Отправка команды с ID: ${commandId}`);
    const response = await axios.post(`${API_URL}/devices/${cameraDevice.id}/commands`, commandPayload, getHeaders());
    expect(response.status).to.equal(200);
    const returnedCommandId = response.data.command.command_id;
    console.log(`[Test getPhoto] API вернул command_id: ${returnedCommandId}`);

    // Ждем завершения операции и записи в историю
    const executedOp = await findOperationInHistoryWithRetry(cameraDevice.id, returnedCommandId, 10, 1500, 2000); // Больше попыток

    expect(executedOp, `Операция getPhoto с command_id=${returnedCommandId} не найдена в истории`).to.exist;
    if (executedOp) {
      // Проверяем, что операция УСПЕШНА (success: true)
      // В предыдущем запуске была ошибка внешнего ключа, поэтому success был false
      expect(executedOp.success, `Операция getPhoto ${returnedCommandId} должна быть успешной`).to.be.true;
      expect(executedOp.status_data, `status_data для ${returnedCommandId} не должен содержать ошибку`).to.not.have.property('error');
      expect(executedOp.status_data).to.have.property('photo_id');
      expect(executedOp.status_data).to.have.property('filename');
      createdPhotoId = executedOp.status_data.photo_id; // Сохраняем ID созданного фото
      console.log(`[Test getPhoto] Фото создано и записано в историю. Photo ID: ${createdPhotoId}`);
    }
  });

  it('должен получить список фотографий для устройства (после создания)', async function() {
    expect(cameraDevice, "Тестовая камера не была создана").to.exist;
    expect(createdPhotoId, "Фотография не была создана в предыдущем тесте").to.be.a('string');

    // Добавляем небольшую паузу перед запросом списка
    await new Promise(resolve => setTimeout(resolve, 500));

    const response = await axios.get(`${API_URL}/devices/${cameraDevice.id}/photos`, getHeaders());
    expect(response.status).to.equal(200);
    expect(response.data).to.have.property('photos').that.is.an('array');
    expect(response.data.photos.length).to.be.greaterThan(0, "Список фото не должен быть пустым");
    // Проверяем, что созданное фото есть в списке
    const foundPhoto = response.data.photos.find(p => p.id === createdPhotoId);
    expect(foundPhoto, `Созданное фото ${createdPhotoId} не найдено в списке для устройства`).to.exist;
  });

  it('должен получить список всех фотографий', async function() {
     expect(createdPhotoId, "Фотография не была создана").to.be.a('string');
     const response = await axios.get(`${API_URL}/photos`, getHeaders());
     expect(response.status).to.equal(200);
     expect(response.data).to.have.property('photos').that.is.an('array');
     expect(response.data.photos.length).to.be.greaterThan(0);
     const foundPhoto = response.data.photos.find(p => p.id === createdPhotoId);
     expect(foundPhoto, `Созданное фото ${createdPhotoId} не найдено в общем списке`).to.exist;
  });

  it('должен получить метаданные фотографии по ID', async function() {
    expect(createdPhotoId, "Фотография не была создана").to.be.a('string');
    const response = await axios.get(`${API_URL}/photos/${createdPhotoId}`, getHeaders());
    expect(response.status).to.equal(200);
    expect(response.data).to.have.property('id', createdPhotoId);
    expect(response.data).to.have.property('device');
    expect(response.data.device).to.have.property('id', cameraDevice.id);
    expect(response.data).to.have.property('metadata');
  });

  it('должен обновлять описание фотографии', async function() {
    expect(createdPhotoId, "Фотография не была создана").to.be.a('string');
    const description = `Обновленное описание ${Date.now()}`;
    const response = await axios.patch(`${API_URL}/photos/${createdPhotoId}/description`, { description }, getHeaders());
    expect(response.status).to.equal(200);
    expect(response.data.photo).to.have.property('description', description);

    // Проверим, что описание сохранилось
    const checkRes = await axios.get(`${API_URL}/photos/${createdPhotoId}`, getHeaders());
    expect(checkRes.data.description).to.equal(description);
  });

   // Добавим тест для просмотра файлов
   it('должен отдавать файлы фото (view, medium, thumbnail)', async function() {
       this.timeout(10000); // Таймаут на запросы файлов
       expect(createdPhotoId, "Фотография не была создана").to.be.a('string');

       // Проверяем view
       const viewRes = await axios.get(`${API_URL}/photos/${createdPhotoId}/view`, { ...getHeaders(), responseType: 'arraybuffer' });
       expect(viewRes.status).to.equal(200);
       expect(viewRes.headers['content-type']).to.equal('image/jpeg');
       expect(viewRes.data.byteLength).to.be.greaterThan(100); // Проверяем, что не пустой

       // Проверяем medium
       const mediumRes = await axios.get(`${API_URL}/photos/${createdPhotoId}/medium`, { ...getHeaders(), responseType: 'arraybuffer' });
       expect(mediumRes.status).to.equal(200);
       expect(mediumRes.headers['content-type']).to.equal('image/jpeg');
       expect(mediumRes.data.byteLength).to.be.greaterThan(50);

       // Проверяем thumbnail
       const thumbRes = await axios.get(`${API_URL}/photos/${createdPhotoId}/thumbnail`, { ...getHeaders(), responseType: 'arraybuffer' });
       expect(thumbRes.status).to.equal(200);
       expect(thumbRes.headers['content-type']).to.equal('image/jpeg');
       expect(thumbRes.data.byteLength).to.be.greaterThan(10);
   });


  it('должен удалять фотографию', async function() {
    expect(createdPhotoId, "Фотография не была создана").to.be.a('string');
    const response = await axios.delete(`${API_URL}/photos/${createdPhotoId}`, getHeaders());
    expect(response.status).to.equal(200);

    // Проверяем, что фото действительно удалено
    try {
      await axios.get(`${API_URL}/photos/${createdPhotoId}`, getHeaders());
      throw new Error('Фото должно быть удалено');
    } catch (error) {
      expect(error.response.status).to.equal(404);
    }
    // Сбрасываем ID, чтобы after hook его не удалял повторно
    createdPhotoId = null;
  });

}); // Конец describe Photos API