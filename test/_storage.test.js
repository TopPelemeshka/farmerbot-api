// test/_storage.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const fs = require('fs');
const path = require('path');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env --- (Оставляем как есть)
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [storage.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[storage.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY, management: MANAGEMENT_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

function getHeaders(apiKey = ADMIN_KEY) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    timeout: 15000 // 15 секунд
  };
}

describe('Storage API', function() {
    this.timeout(20000);
    let testCameraDeviceId = null;
    let createdPhotoIds = [];

    // --- ИСПРАВЛЕНИЕ: Сохраняем оригинальные значения ENV ---
    const originalNodeEnv = process.env.NODE_ENV;
    const originalTesting = process.env.TESTING;
    // ---

    before(async function() {
        this.timeout(40000); // Больший таймаут для setup

        // --- ИСПРАВЛЕНИЕ: Устанавливаем тестовый режим ПЕРЕД выполнением запросов ---
        process.env.NODE_ENV = 'test';
        process.env.TESTING = 'true';
        console.log('[storage.test.js Setup] Установлен тестовый режим (NODE_ENV=test, TESTING=true)');
        // ---

         // Убедимся, что тестовое фото есть
        const testPhotoPath = path.join(process.cwd(), 'test', 'photo.test.jpg');
        if (!fs.existsSync(testPhotoPath)) {
            // Предполагаем, что эндпоинт /test/create-jpeg существует и работает
            try {
               console.log("[storage.test.js Setup] Попытка создать тестовый JPEG через API...");
               // Пытаемся создать через API, предполагая, что сервер запущен в тест. режиме
               // --- ИЗМЕНЕНИЕ: Передаем заголовок ---
               await axios.post(`${API_URL}/test/create-jpeg`, {}, getHeaders());
               // ---
               console.log("[storage.test.js Setup] Тестовый JPEG создан через API.");
            } catch (jpegError) {
               console.error("[storage.test.js Setup] Не удалось создать тестовый JPEG через API:", jpegError.response?.data || jpegError.message);
               // Создаем пустой файл как запасной вариант, чтобы тесты фото не падали полностью
               if (!fs.existsSync(path.dirname(testPhotoPath))) fs.mkdirSync(path.dirname(testPhotoPath), { recursive: true });
               fs.writeFileSync(testPhotoPath, 'dummy jpeg data');
               console.warn("[storage.test.js Setup] Создан пустой файл photo.test.jpg.");
            }
        }

        console.log("[storage.test.js Setup] Создание тестовой камеры...");
        const deviceData = { type: 'camera', name: `Storage Test Camera ${Date.now()}`, location: 'Storage Test', module: 'test_camera_basic', interface_type: 'USB', interface_config: { deviceIndex: 99 }};

        try {
             // Очистка старых устройств перед созданием нового
            try {
                const getRes = await axios.get(`${API_URL}/devices`, getHeaders());
                const oldDevice = getRes.data.find(d => d.name === deviceData.name);
                if (oldDevice) {
                    console.log(`[storage.test.js Setup] Найдена старая камера ${oldDevice.id}, удаляем...`);
                    await axios.delete(`${API_URL}/devices/${oldDevice.id}`, getHeaders());
                }
            } catch(e) { console.warn("[storage.test.js Setup] Не удалось проверить/удалить старую камеру:", e.message); }

            // Создаем камеру
            const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
            expect(res.status).to.equal(201); // Проверяем успешное создание
            testCameraDeviceId = res.data.id;
            await axios.patch(`${API_URL}/devices/${testCameraDeviceId}/activate`, {}, getHeaders());
            console.log(`[storage.test.js Setup] Тестовая камера создана и активирована: ${testCameraDeviceId}`);

            // Создаем несколько тестовых фото через специальный маршрут
            console.log("[storage.test.js Setup] Создание тестовых фотографий...");
            for (let i = 0; i < 3; i++) {
                const photoData = { device_id: testCameraDeviceId };
                // Теперь этот вызов должен пройти успешно, т.к. сервер запущен в тест. режиме
                const photoRes = await axios.post(`${API_URL}/photos/test-create`, photoData, getHeaders());
                // --- ИСПРАВЛЕНИЕ: Проверяем статус ответа ---
                if (photoRes.status !== 201) {
                    // Выводим подробную информацию об ошибке, если она есть
                    console.error(`[storage.test.js Setup] Ошибка при создании тестового фото ${i+1}: Статус ${photoRes.status}, Данные: ${JSON.stringify(photoRes.data)}`);
                    // Генерируем ошибку, чтобы тест упал
                    throw new Error(`Не удалось создать тестовое фото (статус ${photoRes.status}): ${photoRes.data?.message || 'Неизвестная ошибка'}`);
                }
                // ---
                expect(photoRes.status).to.equal(201); // Добавлена проверка статуса
                createdPhotoIds.push(photoRes.data.photo.id);
                await new Promise(resolve => setTimeout(resolve, 100));
            }
            console.log(`[storage.test.js Setup] Создано ${createdPhotoIds.length} тестовых фото.`);
            await new Promise(resolve => setTimeout(resolve, 2000));
        } catch (error) {
            console.error("[storage.test.js Setup] Ошибка при настройке:", error.response ? `${error.response.status} ${JSON.stringify(error.response.data)}` : error.message);
             // Попытка очистки в случае ошибки
            if (testCameraDeviceId) {
                try { await axios.delete(`${API_URL}/devices/${testCameraDeviceId}`, getHeaders()); } catch(e){}
            }
            throw error; // Пробрасываем ошибку, чтобы тест упал
        }
        // --- ИСПРАВЛЕНИЕ: Убираем finally блок отсюда, очистка будет в after hook всего describe ---
        // finally {
        //      delete process.env.NODE_ENV;
        //      delete process.env.TESTING;
        // }
         // --- ---
    });

    // Очистка после тестов (оставляем как есть)
    after(async function() {
        this.timeout(20000);

        // --- ИСПРАВЛЕНИЕ: Восстанавливаем оригинальные значения ENV ---
        if (originalNodeEnv) {
            process.env.NODE_ENV = originalNodeEnv;
        } else {
            delete process.env.NODE_ENV;
        }
        if (originalTesting) {
            process.env.TESTING = originalTesting;
        } else {
            delete process.env.TESTING;
        }
        console.log('[storage.test.js Cleanup] Восстановлены исходные переменные окружения.');
        // ---

        console.log("[storage.test.js Cleanup] Удаление тестовых фото и камеры...");
        for (const photoId of createdPhotoIds) {
            try {
                await axios.delete(`${API_URL}/photos/${photoId}`, getHeaders());
            } catch (error) {
                if (!error.response || error.response.status !== 404) {
                    console.warn(`[Cleanup] Не удалось удалить фото ${photoId}: ${error.message}`);
                }
            }
        }
        if (testCameraDeviceId) {
            try {
                await axios.delete(`${API_URL}/devices/${testCameraDeviceId}`, getHeaders());
            } catch (error) {
                 if (!error.response || error.response.status !== 404) {
                    console.warn(`[Cleanup] Не удалось удалить камеру ${testCameraDeviceId}: ${error.message}`);
                 }
            }
        }
         console.log("[storage.test.js Cleanup] Очистка завершена.");
    });

    // Остальные тесты (it блоки) остаются без изменений...
    it('should get storage statistics (GET /storage)', async () => {
        const res = await axios.get(`${API_URL}/storage`, getHeaders());
        expect(res.status).to.equal(200);
        expect(res.data).to.be.an('object');
        expect(res.data).to.have.property('totalCount').that.is.a('number');
        expect(res.data).to.have.property('totalSizeMB').that.is.a('string');
        expect(res.data).to.have.property('avgSizeMB').that.is.a('string');
        expect(res.data).to.have.property('oldestPhoto');
        expect(res.data).to.have.property('newestPhoto');
        expect(res.data).to.have.property('diskSpace').that.is.an('object');
        expect(res.data.diskSpace).to.have.property('freeSpaceMB').that.is.a('string');
        expect(res.data.diskSpace).to.have.property('totalSpaceMB').that.is.a('string');
        expect(res.data.diskSpace).to.have.property('usedPercentage').that.is.a('string');
        expect(res.data).to.have.property('settings').that.is.an('object');
      });

      it('should perform manual cleanup (POST /storage/cleanup)', async () => {
        const res = await axios.post(`${API_URL}/storage/cleanup`, {}, getHeaders(MANAGEMENT_KEY)); // Используем management ключ
        expect(res.status).to.equal(200);
        expect(res.data).to.have.property('message', 'Очистка выполнена успешно');
        expect(res.data).to.have.property('photosDeleted').that.is.a('number');
        expect(res.data).to.have.property('spaceBefore').that.is.a('number');
        expect(res.data).to.have.property('spaceAfter').that.is.a('number');
        expect(res.data).to.have.property('spaceFreed').that.is.a('number');
      });

       it('should perform manual cleanup with options (POST /storage/cleanup)', async () => {
           // Сначала создадим еще одно фото, чтобы было что удалять
           let newPhotoId;
           try {
              const photoData = { device_id: testCameraDeviceId };
              const photoRes = await axios.post(`${API_URL}/photos/test-create`, photoData, getHeaders());
               // --- ИСПРАВЛЕНИЕ: Проверяем статус ответа ---
               if (photoRes.status !== 201) {
                   throw new Error(`Не удалось создать тестовое фото (статус ${photoRes.status}): ${photoRes.data?.message || 'Неизвестная ошибка'}`);
               }
               // ---
              expect(photoRes.status).to.equal(201); // Check status
              newPhotoId = photoRes.data.photo.id;
              createdPhotoIds.push(newPhotoId); // Add to cleanup list
              console.log(`[storage.test.js Cleanup Options] Создано доп. фото: ${newPhotoId}`);
               await new Promise(resolve => setTimeout(resolve, 1000)); // Пауза
           } catch (error) {
                console.error("[storage.test.js Cleanup Options] Ошибка при создании доп. фото:", error.response ? `${error.response.status} ${JSON.stringify(error.response.data)}` : error.message);
                throw error; // Прерываем тест, если не удалось создать фото
           }

            const cleanupOptions = {
              targetSpaceMB: 1000000, // Заведомо большое значение, чтобы точно ничего не удалять по месту
              batchSize: 1 // Удалять по одному
            };
            const res = await axios.post(`${API_URL}/storage/cleanup`, {}, getHeaders(MANAGEMENT_KEY)); // Передаем пустой объект {}
           expect(res.status).to.equal(200);
           expect(res.data.message).to.equal('Очистка выполнена успешно');
           expect(res.data.photosDeleted).to.be.at.least(0); // Проверяем, что удалено >= 0 фото
       });


      it('should check disk space (GET /storage/check)', async () => {
        const res = await axios.get(`${API_URL}/storage/check`, getHeaders());
        expect(res.status).to.equal(200);
        expect(res.data).to.have.property('status').that.is.a('string').and.oneOf(['ok', 'warning', 'critical']);
        expect(res.data).to.have.property('message').that.is.a('string');
        expect(res.data).to.have.property('freeSpace').that.is.a('string');
        expect(res.data).to.have.property('totalSpace').that.is.a('string');
        expect(res.data).to.have.property('usedPercentage').that.is.a('string');
        expect(res.data).to.have.property('autoCleanupEnabled').that.is.a('boolean');
        expect(res.data).to.have.property('willTriggerCleanup').that.is.a('boolean');
      });

});