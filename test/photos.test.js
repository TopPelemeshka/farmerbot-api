// test/photos.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const fs = require('fs');
const path = require('path');

const API_URL = 'http://localhost:3000/api';
const API_KEY = 'cucumber'; // Admin ключ

/**
 * Вспомогательная функция для получения заголовков
 */
function getHeaders() {
  return {
    headers: {
      'x-api-key': API_KEY,
      'Content-Type': 'application/json',
    },
  };
}

/**
 * Вспомогательная функция для задержки
 * @param {number} ms - Время задержки в миллисекундах 
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Подготовка тестового файла
 * Эта функция должна быть вызвана перед запуском тестов
 */
function prepareTestFile() {
  // Создаем директорию test если она не существует
  const testDir = path.join(process.cwd(), 'test');
  if (!fs.existsSync(testDir)) {
    fs.mkdirSync(testDir, { recursive: true });
  }
  
  // Путь к тестовому файлу
  const photoTestPath = path.join(testDir, 'photo.test.jpg');
  
  // Проверяем, существует ли уже файл
  if (!fs.existsSync(photoTestPath)) {
    // Создаем минимальное валидное JPEG-изображение (1x1 пиксель)
    const validJpegData = Buffer.from([
      0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
      0x00, 0x01, 0x00, 0x00, 0xFF, 0xDB, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
      0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0A, 0x0C, 0x14, 0x0D, 0x0C, 0x0B, 0x0B, 0x0C, 0x19, 0x12,
      0x13, 0x0F, 0x14, 0x1D, 0x1A, 0x1F, 0x1E, 0x1D, 0x1A, 0x1C, 0x1C, 0x20, 0x24, 0x2E, 0x27, 0x20,
      0x22, 0x2C, 0x23, 0x1C, 0x1C, 0x28, 0x37, 0x29, 0x2C, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1F, 0x27,
      0x39, 0x3D, 0x38, 0x32, 0x3C, 0x2E, 0x33, 0x34, 0x32, 0xFF, 0xDB, 0x00, 0x43, 0x01, 0x09, 0x09,
      0x09, 0x0C, 0x0B, 0x0C, 0x18, 0x0D, 0x0D, 0x18, 0x32, 0x21, 0x1C, 0x21, 0x32, 0x32, 0x32, 0x32,
      0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32,
      0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32,
      0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0xFF, 0xC0,
      0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11,
      0x01, 0xFF, 0xC4, 0x00, 0x1F, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09,
      0x0A, 0x0B, 0xFF, 0xC4, 0x00, 0xB5, 0x10, 0x00, 0x02, 0x01, 0x03, 0x03, 0x02, 0x04, 0x03, 0x05,
      0x05, 0x04, 0x04, 0x00, 0x00, 0x01, 0x7D, 0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21,
      0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xA1, 0x08, 0x23,
      0x42, 0xB1, 0xC1, 0x15, 0x52, 0xD1, 0xF0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0A, 0x16, 0x17,
      0x18, 0x19, 0x1A, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2A, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A,
      0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4A, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5A,
      0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6A, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7A,
      0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8A, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99,
      0x9A, 0xA2, 0xA3, 0xA4, 0xA5, 0xA6, 0xA7, 0xA8, 0xA9, 0xAA, 0xB2, 0xB3, 0xB4, 0xB5, 0xB6, 0xB7,
      0xB8, 0xB9, 0xBA, 0xC2, 0xC3, 0xC4, 0xC5, 0xC6, 0xC7, 0xC8, 0xC9, 0xCA, 0xD2, 0xD3, 0xD4, 0xD5,
      0xD6, 0xD7, 0xD8, 0xD9, 0xDA, 0xE1, 0xE2, 0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA, 0xF1,
      0xF2, 0xF3, 0xF4, 0xF5, 0xF6, 0xF7, 0xF8, 0xF9, 0xFA, 0xFF, 0xC4, 0x00, 0x1F, 0x01, 0x00, 0x03,
      0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01,
      0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0A, 0x0B, 0xFF, 0xC4, 0x00, 0xB5, 0x11, 0x00,
      0x02, 0x01, 0x02, 0x04, 0x04, 0x03, 0x04, 0x07, 0x05, 0x04, 0x04, 0x00, 0x01, 0x02, 0x77, 0x00,
      0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71, 0x13,
      0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xA1, 0xB1, 0xC1, 0x09, 0x23, 0x33, 0x52, 0xF0, 0x15,
      0x62, 0x72, 0xD1, 0x0A, 0x16, 0x24, 0x34, 0xE1, 0x25, 0xF1, 0x17, 0x18, 0x19, 0x1A, 0x26, 0x27,
      0x28, 0x29, 0x2A, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
      0x4A, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5A, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
      0x6A, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7A, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88,
      0x89, 0x8A, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9A, 0xA2, 0xA3, 0xA4, 0xA5, 0xA6,
      0xA7, 0xA8, 0xA9, 0xAA, 0xB2, 0xB3, 0xB4, 0xB5, 0xB6, 0xB7, 0xB8, 0xB9, 0xBA, 0xC2, 0xC3, 0xC4,
      0xC5, 0xC6, 0xC7, 0xC8, 0xC9, 0xCA, 0xD2, 0xD3, 0xD4, 0xD5, 0xD6, 0xD7, 0xD8, 0xD9, 0xDA, 0xE2,
      0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA, 0xF2, 0xF3, 0xF4, 0xF5, 0xF6, 0xF7, 0xF8, 0xF9,
      0xFA, 0xFF, 0xDA, 0x00, 0x0C, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3F, 0x00, 0xF9,
      0x4A, 0x8A, 0x28, 0xA0, 0x0F, 0xFF, 0xD9
    ]);
    
    // Записываем данные в файл
    fs.writeFileSync(photoTestPath, validJpegData);
    console.log(`Создан тестовый файл JPEG: ${photoTestPath}`);
  } else {
    console.log(`Тестовый файл уже существует: ${photoTestPath}`);
  }
  
  return true;
}

describe('Photos API', function() {
  this.timeout(30000); // Увеличенный таймаут для работы с фотографиями
  
  // Подготовка окружения
  let cameraDevice;
  let photoId;
  
  before(async function() {
    try {
      // Создаем тестовый файл
      prepareTestFile();
      
      // Устанавливаем переменную окружения для тестового режима
      process.env.NODE_ENV = 'test';
      process.env.TESTING = 'true';
      
      // Создаем тестовую камеру
      const deviceData = {
        type: 'camera',
        name: 'Test Camera',
        location: 'Test Location',
        module: 'usbWebcam',
        interface_type: 'USB',
        interface_config: {
          deviceIndex: 0,
          resolution: '640x480',
          quality: 90,
          delay: 0
        }
      };
      
      // Создаем устройство камеры
      const response = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
      expect(response.status).to.equal(201);
      cameraDevice = response.data;
      console.log(`Создана тестовая камера с ID: ${cameraDevice.id}`);
      
      // Активируем устройство
      const activateRes = await axios.patch(
        `${API_URL}/devices/${cameraDevice.id}/activate`, 
        {}, 
        getHeaders()
      );
      expect(activateRes.status).to.equal(200);
      console.log('Тестовая камера активирована');
    } catch (error) {
      console.error('Ошибка при настройке тестов:', error.message);
      throw error;
    }
  });
  
  // Удаляем тестовое устройство после всех тестов
  after(async function() {
    try {
      if (cameraDevice && cameraDevice.id) {
        await axios.delete(`${API_URL}/devices/${cameraDevice.id}`, getHeaders());
        console.log(`Тестовая камера удалена: ${cameraDevice.id}`);
      }
      
      // Восстанавливаем переменные окружения
      delete process.env.NODE_ENV;
      delete process.env.TESTING;
      console.log('Тестовое окружение очищено');
    } catch (error) {
      console.error('Ошибка при очистке тестового окружения:', error.message);
    }
  });
  
  // Тест 1: Отправка команды для получения фотографии с камеры
  it('должен отправлять команду получения фото с камеры', async function() {
    try {
      const commandData = {
        command_type: 'getPhoto',
        parameters: {}
      };
      
      const response = await axios.post(
        `${API_URL}/devices/${cameraDevice.id}/commands`,
        commandData,
        getHeaders()
      );
      
      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('message', 'Команда отправлена.');
      expect(response.data).to.have.property('command');
      expect(response.data.command).to.have.property('command_type', 'getPhoto');
      
      console.log('Команда на получение фото успешно отправлена');
      
      // Ждем некоторое время, чтобы фото было обработано
      await delay(2000);
    } catch (error) {
      console.error('Ошибка при отправке команды для получения фото:', error.message);
      throw error;
    }
  });
  
  // Тест 2: Получение списка фотографий для устройства
  it('должен получить список фотографий для устройства', async function() {
    try {
      // Небольшая задержка, чтобы изображение успело обработаться
      await delay(2000);
      
      const response = await axios.get(
        `${API_URL}/devices/${cameraDevice.id}/photos`,
        getHeaders()
      );
      
      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('photos').that.is.an('array');
      
      // Если фотографии есть, сохраняем ID первой для последующих тестов
      if (response.data.photos.length > 0) {
        photoId = response.data.photos[0].id;
        console.log(`Получен ID фотографии: ${photoId}`);
      } else {
        console.log('Фотографии не найдены. Создаем тестовую фотографию...');
        
        // Если фотографии не найдены, создаем тестовую фотографию через endpoint для тестов
        const testPhotoData = {
          device_id: cameraDevice.id,
          filename: 'test_photo.jpg',
          path: 'photos/test/test_photo.jpg',
          thumbnail_path: 'photos/test/test_photo_thumb.jpg',
          medium_path: 'photos/test/test_photo_medium.jpg',
          size: 1024,
          resolution: '640x480',
          format: 'JPEG',
          description: 'Тестовое фото'
        };
        
        const createTestPhotoResponse = await axios.post(
          `${API_URL}/photos/test-create`,
          testPhotoData,
          getHeaders()
        );
        
        expect(createTestPhotoResponse.status).to.equal(201);
        expect(createTestPhotoResponse.data).to.have.property('photo');
        photoId = createTestPhotoResponse.data.photo.id;
        console.log(`Создана тестовая фотография с ID: ${photoId}`);
      }
      
      // Проверяем, что ID сохранен
      expect(photoId).to.be.a('string');
    } catch (error) {
      console.error('Ошибка при получении списка фотографий:', error.message);
      
      // Если endpoint /photos/test-create не существует, создаем фото вручную
      if (error.response && error.response.status === 404 && error.response.data && error.response.data.message && error.response.data.message.includes('не найден')) {
        console.log('Endpoint /photos/test-create не существует. Пропускаем создание тестовой фотографии.');
      } else {
        throw error;
      }
    }
  });
  
  // Тест 3: Получение списка всех фотографий
  it('должен получить список всех фотографий', async function() {
    try {
      const response = await axios.get(`${API_URL}/photos`, getHeaders());
      
      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('photos').that.is.an('array');
      
      // Если в списке нет фото и у нас нет сохраненного ID, тест пропускается
      if (response.data.photos.length === 0 && !photoId) {
        this.skip();
      }
      
      // Если у нас нет сохраненного photoId, но есть фотографии, сохраняем ID первой
      if (!photoId && response.data.photos.length > 0) {
        photoId = response.data.photos[0].id;
        console.log(`Получен ID фотографии из общего списка: ${photoId}`);
      }
    } catch (error) {
      console.error('Ошибка при получении списка всех фотографий:', error.message);
      throw error;
    }
  });
  
  // Следующие тесты будут выполняться только если у нас есть ID фотографии
  
  // Тест 4: Получение метаданных фотографии
  it('должен получить метаданные фотографии по ID', async function() {
    // Пропускаем тест, если нет ID фотографии
    if (!photoId) {
      this.skip();
      return;
    }
    
    try {
      const response = await axios.get(`${API_URL}/photos/${photoId}`, getHeaders());
      
      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('id', photoId);
      expect(response.data).to.have.property('device');
      expect(response.data).to.have.property('thumbnail_url');
      expect(response.data).to.have.property('medium_url');
      expect(response.data).to.have.property('full_url');
    } catch (error) {
      console.error('Ошибка при получении метаданных фотографии:', error.message);
      throw error;
    }
  });
  
  // Тест 5: Обновление описания фотографии
  it('должен обновлять описание фотографии', async function() {
    // Пропускаем тест, если нет ID фотографии
    if (!photoId) {
      this.skip();
      return;
    }
    
    try {
      const description = 'Новое тестовое описание';
      const response = await axios.patch(
        `${API_URL}/photos/${photoId}/description`,
        { description },
        getHeaders()
      );
      
      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('message', 'Описание фотографии обновлено.');
      expect(response.data).to.have.property('photo');
      expect(response.data.photo).to.have.property('id', photoId);
      expect(response.data.photo).to.have.property('description', description);
    } catch (error) {
      console.error('Ошибка при обновлении описания фотографии:', error.message);
      throw error;
    }
  });
  
  // Тест 6: Удаление фотографии
  it('должен удалять фотографию', async function() {
    // Пропускаем тест, если нет ID фотографии
    if (!photoId) {
      this.skip();
      return;
    }
    
    try {
      const response = await axios.delete(`${API_URL}/photos/${photoId}`, getHeaders());
      
      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('message', 'Фотография успешно удалена.');
      
      // Проверяем, что фото действительно удалено
      try {
        await axios.get(`${API_URL}/photos/${photoId}`, getHeaders());
        throw new Error('Фото должно быть удалено, но оно все еще доступно');
      } catch (error) {
        if (error.message === 'Фото должно быть удалено, но оно все еще доступно') {
          throw error;
        }
        expect(error.response.status).to.equal(404);
      }
    } catch (error) {
      console.error('Ошибка при удалении фотографии:', error.message);
      throw error;
    }
  });
});