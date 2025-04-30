// test/schedules.test.js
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
    console.warn('WARN [schedules.test.js]: API_KEYS не найдены в .env. Используются ключи по умолчанию.');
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
  console.log(`[schedules.test.js] Используемые ключи - Admin: ${keys.admin.substring(0, 4)}...`);
  return keys;
}
const { admin: ADMIN_KEY } = getApiKeysFromEnv();
// --- Конец логики получения ключей ---

// Вспомогательная функция для получения заголовков
function getHeaders(apiKey = ADMIN_KEY) { // Используем ADMIN_KEY по умолчанию
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

describe('Schedules API', () => {
  let createdDeviceId;
  let createdScheduleId;
  let sensorDeviceId; // Для тестов sensor_periodic

  // Создание устройств перед тестами
  before(async () => {
    // Устройство для обычных расписаний
    const deviceData = {
      type: 'irrigation',
      name: `Test Irrigation Schedules ${Date.now()}`, // Уникальное имя
      location: 'Test Location',
      module: 'test_irrigation_basic',
      port: 2345,
      interface_type: 'USB',
      performance: 1000,
    };
    const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
    expect(res.status).to.equal(201);
    createdDeviceId = res.data.id;

    // Сенсорное устройство для тестов sensor_periodic
    const sensorData = {
        type: 'sensor',
        name: `Periodic Sensor Schedules ${Date.now()}`, // Уникальное имя
        location: 'Test Location Sensor',
        module: 'test_sensor_basic',
        port: 9991,
        interface_type: 'USB',
    };
    const resSensor = await axios.post(`${API_URL}/devices`, sensorData, getHeaders());
    expect(resSensor.status).to.equal(201);
    sensorDeviceId = resSensor.data.id;
  });

  // Удаление устройств после тестов
  after(async () => {
    console.log('[Cleanup] Ожидание перед удалением устройства...');
    await new Promise(resolve => setTimeout(resolve, 2000));
    if (createdDeviceId) {
        // Удаляем расписание, если оно осталось
        if (createdScheduleId) {
            try { await axios.delete(`${API_URL}/devices/${createdDeviceId}/schedules/${createdScheduleId}`, getHeaders()); } catch(e) {}
        }
      await axios.delete(`${API_URL}/devices/${createdDeviceId}`, getHeaders());
    }
    if (sensorDeviceId) {
      await axios.delete(`${API_URL}/devices/${sensorDeviceId}`, getHeaders());
    }
  });

  // Тест создания расписания
  describe('POST /devices/:id/schedules', () => {
    it('should create a new schedule (periodic)', async () => {
      const scheduleData = {
        schedule_type: 'periodic', // Изменили на periodic для проверки volume
        interval: 60,
        volume: 500, // Добавили volume
      };

      const response = await axios.post(
        `${API_URL}/devices/${createdDeviceId}/schedules`,
        scheduleData,
        getHeaders() // Используем getHeaders()
      );

      expect(response.status).to.equal(201);
      expect(response.data).to.have.property('message', 'Расписание создано.');
      expect(response.data).to.have.property('schedule');
      expect(response.data.schedule).to.have.property('schedule_type', 'periodic'); // Проверяем тип
      expect(response.data.schedule).to.have.property('interval', 60);
      expect(response.data.schedule).to.have.property('volume', 500);

      createdScheduleId = response.data.schedule.id; // Сохраняем ID для удаления
    });

    it('should return 400 for missing required fields (periodic)', async () => {
      const scheduleData = {
        schedule_type: 'periodic',
        // пропущены interval и volume
      };

      try {
        await axios.post(
          `${API_URL}/devices/${createdDeviceId}/schedules`,
          scheduleData,
          getHeaders() // Используем getHeaders()
        );
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('message');
        expect(error.response.data.message).to.match(/Для "periodic" необходимо указать "interval" \(в минутах\) и "volume"/i); // Обновленное сообщение
      }
    });

    it('should return 400 for invalid UUID', async () => {
      const scheduleData = { schedule_type: 'periodic', interval: 60, volume: 500 };
      try {
        await axios.post(
          `${API_URL}/devices/non-existent-id/schedules`,
          scheduleData,
          getHeaders() // Используем getHeaders()
        );
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors[0]).to.have.property('msg', 'id должен быть валидным UUID.');
      }
    });

    it('should return 404 for non-existent device with valid UUID', async () => {
      const scheduleData = { schedule_type: 'periodic', interval: 60, volume: 500 };
      const nonExistentUUID = '123e4567-e89b-12d3-a456-426614174000';

      try {
        await axios.post(
          `${API_URL}/devices/${nonExistentUUID}/schedules`,
          scheduleData,
          getHeaders() // Используем getHeaders()
        );
        throw new Error('Request should have failed with 404');
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data).to.have.property('message', 'Устройство не найдено.');
      }
    });
  });

  // Тест получения расписаний устройства
  describe('GET /devices/:id/schedules', () => {
    it('should retrieve all schedules for the device', async () => {
      expect(createdScheduleId, "Schedule ID не был создан в предыдущем тесте").to.be.a('string'); // Убедимся, что ID есть
      const response = await axios.get(
        `${API_URL}/devices/${createdDeviceId}/schedules`,
        getHeaders() // Используем getHeaders()
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.be.an('array');
      expect(response.data.length).to.be.at.least(1);

      const schedule = response.data.find((s) => s.id === createdScheduleId);
      expect(schedule).to.exist;
      expect(schedule).to.have.property('schedule_type', 'periodic'); // Проверяем тип созданного расписания
    });

    it('should return 400 for invalid UUID', async () => {
      try {
        await axios.get(
          `${API_URL}/devices/non-existent-id/schedules`,
          getHeaders() // Используем getHeaders()
        );
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors[0]).to.have.property('msg', 'id должен быть валидным UUID.');
      }
    });

    it('should return 404 for non-existent device with valid UUID', async () => {
      const nonExistentUUID = '123e4567-e89b-12d3-a456-426614174001';
      try {
        await axios.get(
          `${API_URL}/devices/${nonExistentUUID}/schedules`,
          getHeaders() // Используем getHeaders()
        );
        throw new Error('Request should have failed with 404');
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data).to.have.property('message', 'Устройство не найдено.');
      }
    });
  });

  // Тест удаления расписания
  describe('DELETE /devices/:id/schedules/:scheduleId', () => {
    it('should delete the schedule', async () => {
      expect(createdScheduleId, "Schedule ID не был создан для удаления").to.be.a('string');
      const response = await axios.delete(
        `${API_URL}/devices/${createdDeviceId}/schedules/${createdScheduleId}`,
        getHeaders() // Используем getHeaders()
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('message', 'Расписание удалено.');
      createdScheduleId = null; // Сбрасываем ID, так как расписание удалено
    });

    it('should return 400 for invalid UUIDs', async () => {
      try {
        await axios.delete(
          `${API_URL}/devices/non-existent-id/schedules/non-existent-schedule-id`,
          getHeaders() // Используем getHeaders()
        );
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors.some(err => err.msg === 'id должен быть валидным UUID.')).to.be.true;
        expect(error.response.data.errors.some(err => err.msg === 'scheduleId должен быть валидным UUID.')).to.be.true;
      }
    });

    it('should return 404 for non-existent schedule', async () => {
      try {
        const fakeScheduleId = '123e4567-e89b-12d3-a456-426614174002';
        await axios.delete(
          `${API_URL}/devices/${createdDeviceId}/schedules/${fakeScheduleId}`,
          getHeaders() // Используем getHeaders()
        );
        throw new Error('Request should have failed with 404');
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data).to.have.property('message', 'Расписание не найдено.');
      }
    });

    it('should return 403 if schedule does not belong to the device', async () => {
      // Создаем другое устройство
      const otherDeviceData = { type: 'lamp', name: 'Other Lamp Schedules', location: 'Other Location', module: 'test_lamp_basic', port: 3456, interface_type: 'USB', performance: 1200 };
      const otherRes = await axios.post(`${API_URL}/devices`, otherDeviceData, getHeaders());
      const otherDeviceId = otherRes.data.id;

      // Создаем расписание для первого устройства
      const scheduleData = { schedule_type: 'periodic', interval: 30, volume: 300 };
      const scheduleRes = await axios.post(`${API_URL}/devices/${createdDeviceId}/schedules`, scheduleData, getHeaders());
      const scheduleId = scheduleRes.data.schedule.id;
      createdScheduleId = scheduleId; // Сохраняем для очистки

      // Попытка удалить расписание через другое устройство
      try {
        await axios.delete(
          `${API_URL}/devices/${otherDeviceId}/schedules/${scheduleId}`,
          getHeaders() // Используем getHeaders()
        );
        throw new Error('Request should have failed with 403');
      } catch (error) {
        expect(error.response.status).to.equal(403);
        expect(error.response.data).to.have.property('message', 'Недостаточно прав для удаления этого расписания.');
      } finally {
          // Очистка: удаляем другое устройство
          await axios.delete(`${API_URL}/devices/${otherDeviceId}`, getHeaders());
      }
    });
  });

  // Тесты для типа sensor_periodic
  describe('Schedules API - sensor_periodic type', () => {
    let sensorScheduleId;

    it('should create sensor_periodic schedule with valid interval', async () => {
      const scheduleData = {
        schedule_type: 'sensor_periodic',
        interval: 10, // раз в 10 секунд
      };

      const response = await axios.post(
        `${API_URL}/devices/${sensorDeviceId}/schedules`,
        scheduleData,
        getHeaders() // Используем getHeaders()
      );

      expect(response.status).to.equal(201);
      expect(response.data).to.have.property('message', 'Расписание создано.');
      expect(response.data.schedule).to.have.property('schedule_type', 'sensor_periodic');
      expect(response.data.schedule).to.have.property('interval', 10);
      sensorScheduleId = response.data.schedule.id; // Сохраняем для удаления
    });

    it('should fail to create sensor_periodic schedule without interval', async () => {
      const scheduleData = {
        schedule_type: 'sensor_periodic',
      };

      try {
        await axios.post(
          `${API_URL}/devices/${sensorDeviceId}/schedules`,
          scheduleData,
          getHeaders() // Используем getHeaders()
        );
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('message');
        expect(error.response.data.message).to.match(/Для "sensor_periodic" необходимо указать положительный "interval"/i);
      }
    });

    it('should fail to create non-sensor_periodic schedule for sensor device', async () => {
        const scheduleData = {
          schedule_type: 'periodic', // Неправильный тип для сенсора
          interval: 60,
          volume: 100
        };
        try {
          await axios.post(
            `${API_URL}/devices/${sensorDeviceId}/schedules`,
            scheduleData,
            getHeaders() // Используем getHeaders()
          );
          throw new Error('Request should have failed with 400');
        } catch (error) {
          expect(error.response.status).to.equal(400);
          expect(error.response.data).to.have.property('message', 'Для сенсора допускается только тип расписания "sensor_periodic".');
        }
      });

     // Очистка расписания для сенсора
     after(async () => {
         if(sensorScheduleId) {
            try { await axios.delete(`${API_URL}/devices/${sensorDeviceId}/schedules/${sensorScheduleId}`, getHeaders()); } catch(e) {}
         }
     });
  });

});