// test/webcams.test.js
require('dotenv').config();
const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const os = require('os');

const API_URL = 'http://localhost:3000/api';

// --- Логика получения ключей из .env ---
function getApiKeysFromEnv() {
  const apiKeysEnv = process.env.API_KEYS;
  const defaultKeys = { admin: 'cucumber', management: 'sunflower', read_only: 'pumpkin' };
  if (!apiKeysEnv) {
    console.warn('WARN [webcams.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[webcams.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

function getHeaders(apiKey = ADMIN_KEY) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

describe('Webcams API (GET /devices/webcams)', function() {
  this.timeout(15000); // Увеличиваем таймаут, т.к. сканирование может занять время

  let registeredCameraId = null;
  const testCameraIndex = 0; // Используем первую тестовую камеру

  before(async function() {
    this.timeout(20000);
    process.env.NODE_ENV = 'test'; // Включаем тестовый режим для модуля usbWebcam
    process.env.TESTING = 'true';

    // Попытка удалить старую камеру, если она есть
     try {
          const getRes = await axios.get(`${API_URL}/devices`, getHeaders());
          const oldDevices = getRes.data.filter(d => d.name === 'Registered Test Webcam');
          if (oldDevices.length > 0) {
              console.log(`[Webcam Test Setup] Найдена старая тестовая камера, удаляем...`);
              await axios.delete(`${API_URL}/devices/${oldDevices[0].id}`, getHeaders());
          }
     } catch (e) { console.warn("[Webcam Test Setup] Не удалось проверить/удалить старую камеру:", e.message); }


    // Регистрируем одну из камер для теста
    const deviceData = {
      type: 'camera',
      name: 'Registered Test Webcam',
      location: 'Webcam Test Area',
      module: 'usbWebcam',
      interface_type: 'USB',
      interface_config: {
        deviceIndex: testCameraIndex, // Регистрируем камеру с индексом 0
        resolution: '1280x720'
      }
    };
    try {
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
      registeredCameraId = res.data.id;
      await axios.patch(`${API_URL}/devices/${registeredCameraId}/activate`, {}, getHeaders());
      console.log(`[Webcam Test Setup] Зарегистрирована и активирована тестовая камера: ${registeredCameraId}`);
    } catch (error) {
      console.error("[Webcam Test Setup] Ошибка регистрации камеры:", error.response?.data || error.message);
      registeredCameraId = null; // Сбрасываем ID в случае ошибки
    }
     await new Promise(resolve => setTimeout(resolve, 1000)); // Пауза
  });

  after(async function() {
    this.timeout(10000);
    if (registeredCameraId) {
        try {
            await axios.delete(`${API_URL}/devices/${registeredCameraId}`, getHeaders());
            console.log(`[Webcam Test Cleanup] Удалена зарегистрированная камера: ${registeredCameraId}`);
        } catch(e) { console.warn(`[Webcam Test Cleanup] Ошибка удаления камеры: ${e.message}`); }
    }
    delete process.env.NODE_ENV; // Выключаем тестовый режим
    delete process.env.TESTING;
  });

  it('should return a list of webcams', async () => {
    const res = await axios.get(`${API_URL}/devices/webcams`, getHeaders());
    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('object');
    expect(res.data).to.have.property('total').that.is.a('number').and.is.greaterThan(0);
    expect(res.data).to.have.property('cameras').that.is.an('array').with.lengthOf(res.data.total);
    expect(res.data).to.have.property('api_version', '1.3');
    expect(res.data).to.have.property('timestamp');

    const firstCamera = res.data.cameras[0];
    expect(firstCamera).to.have.property('index').that.is.a('number');
    expect(firstCamera).to.have.property('name').that.is.a('string');
    expect(firstCamera).to.have.property('is_connected').that.is.a('boolean');
    expect(firstCamera).to.have.property('is_registered').that.is.a('boolean');
    expect(firstCamera).to.have.property('supported_resolutions').that.is.an('array');
    expect(firstCamera).to.have.property('supported_formats').that.is.an('array');
  });

  it('should correctly identify a registered camera', async () => {
     expect(registeredCameraId, "Камера не была зарегистрирована в before hook").to.not.be.null;
    const res = await axios.get(`${API_URL}/devices/webcams`, getHeaders());
    expect(res.status).to.equal(200);

    const registeredCamInfo = res.data.cameras.find(cam => cam.index === testCameraIndex);
    expect(registeredCamInfo, `Камера с индексом ${testCameraIndex} не найдена в списке`).to.exist;

    expect(registeredCamInfo.is_registered).to.be.true;
    expect(registeredCamInfo.device_id).to.equal(registeredCameraId);
    expect(registeredCamInfo.device_name).to.equal('Registered Test Webcam');
    expect(registeredCamInfo.is_active).to.be.true;
    expect(registeredCamInfo).to.have.property('current_config');
    expect(registeredCamInfo.current_config).to.have.property('resolution', '1280x720');
    expect(registeredCamInfo).to.not.have.property('default_config'); // У зарегистрированной не должно быть default_config
  });

  it('should show default_config for unregistered cameras', async () => {
    const res = await axios.get(`${API_URL}/devices/webcams`, getHeaders());
    expect(res.status).to.equal(200);

    const unregisteredCameras = res.data.cameras.filter(cam => !cam.is_registered);
    expect(unregisteredCameras.length).to.be.greaterThan(0, "Должна быть хотя бы одна незарегистрированная тестовая камера");

    unregisteredCameras.forEach(cam => {
      expect(cam).to.have.property('default_config');
      expect(cam).to.not.have.property('current_config');
      expect(cam.is_active).to.be.null;
      expect(cam.device_id).to.be.null;
    });
  });

});