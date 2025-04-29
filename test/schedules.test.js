// test/schedules.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api'; // Замените на ваш актуальный URL
const API_KEY = 'cucumber'; // Замените на ваш актуальный API-ключ

// Вспомогательная функция для получения заголовков
function getHeaders(apiKey = API_KEY) {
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

  // Создание устройства перед тестами
  before(async () => {
    const deviceData = {
      type: 'irrigation',
      name: 'Test Irrigation',
      location: 'Test Location',
      module: 'test_irrigation_basic',
      port: 2345,
      interface_type: 'USB', // Добавлено обязательное поле
      performance: 1000,
    };

    const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
    expect(res.status).to.equal(201);
    expect(res.data).to.have.property('id');
    createdDeviceId = res.data.id;
  });

  // Тест создания расписания
  describe('POST /devices/:id/schedules', () => {
    it('should create a new schedule', async () => {
      const scheduleData = {
        schedule_type: 'interval',
        interval: 60, // каждую минуту
        volume: 500, // объем воды
      };

      const response = await axios.post(
        `${API_URL}/devices/${createdDeviceId}/schedules`,
        scheduleData,
        getHeaders()
      );

      expect(response.status).to.equal(201);
      expect(response.data).to.have.property('message', 'Расписание создано.');
      expect(response.data).to.have.property('schedule');
      expect(response.data.schedule).to.have.property('schedule_type', 'interval');
      expect(response.data.schedule).to.have.property('interval', 60);
      expect(response.data.schedule).to.have.property('volume', 500);

      createdScheduleId = response.data.schedule.id;
    });

    it('should return 400 for missing required fields', async () => {
      const scheduleData = {
        schedule_type: 'periodic',
        // пропущены interval и volume
      };

      try {
        await axios.post(
          `${API_URL}/devices/${createdDeviceId}/schedules`,
          scheduleData,
          getHeaders()
        );
        // Если запрос не выбросит ошибку, тест не должен пройти
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('message');
        expect(error.response.data.message).to.match(/необходимо указать/);
      }
    });

    it('should return 400 for invalid UUID', async () => {
      const scheduleData = {
        schedule_type: 'interval',
        interval: 60,
        volume: 500,
      };

      try {
        await axios.post(
          `${API_URL}/devices/non-existent-id/schedules`,
          scheduleData,
          getHeaders()
        );
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors).to.be.an('array').that.is.not.empty;
        expect(error.response.data.errors[0]).to.have.property('msg', 'id должен быть валидным UUID.');
      }
    });

    it('should return 404 for non-existent device with valid UUID', async () => {
      const scheduleData = {
        schedule_type: 'interval',
        interval: 60,
        volume: 500,
      };

      const nonExistentUUID = '123e4567-e89b-12d3-a456-426614174000'; // Пример валидного UUID

      try {
        await axios.post(
          `${API_URL}/devices/${nonExistentUUID}/schedules`,
          scheduleData,
          getHeaders()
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
      const response = await axios.get(
        `${API_URL}/devices/${createdDeviceId}/schedules`,
        getHeaders()
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.be.an('array');
      expect(response.data.length).to.be.at.least(1);

      const schedule = response.data.find((s) => s.id === createdScheduleId);
      expect(schedule).to.exist;
      expect(schedule).to.have.property('schedule_type', 'interval');
    });

    it('should return 400 for invalid UUID', async () => {
      try {
        await axios.get(
          `${API_URL}/devices/non-existent-id/schedules`,
          getHeaders()
        );
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors).to.be.an('array').that.is.not.empty;
        expect(error.response.data.errors[0]).to.have.property('msg', 'id должен быть валидным UUID.');
      }
    });

    it('should return 404 for non-existent device with valid UUID', async () => {
      const nonExistentUUID = '123e4567-e89b-12d3-a456-426614174001'; // Другой валидный UUID

      try {
        await axios.get(
          `${API_URL}/devices/${nonExistentUUID}/schedules`,
          getHeaders()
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
      const response = await axios.delete(
        `${API_URL}/devices/${createdDeviceId}/schedules/${createdScheduleId}`,
        getHeaders()
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('message', 'Расписание удалено.');
    });

    it('should return 400 for invalid UUIDs', async () => {
      try {
        await axios.delete(
          `${API_URL}/devices/non-existent-id/schedules/non-existent-schedule-id`,
          getHeaders()
        );
        throw new Error('Request should have failed with 400');
      } catch (error) {
        expect(error.response.status).to.equal(400);
        expect(error.response.data).to.have.property('errors');
        expect(error.response.data.errors).to.be.an('array').that.is.not.empty;
        // Проверка на сообщение об ошибке для первого невалидного UUID
        expect(error.response.data.errors.some(err => err.msg === 'id должен быть валидным UUID.')).to.be.true;
        // Проверка на сообщение об ошибке для второго невалидного UUID
        expect(error.response.data.errors.some(err => err.msg === 'scheduleId должен быть валидным UUID.')).to.be.true;
      }
    });

    it('should return 404 for non-existent schedule', async () => {
      try {
        const fakeScheduleId = '123e4567-e89b-12d3-a456-426614174002'; // Валидационный UUID
        await axios.delete(
          `${API_URL}/devices/${createdDeviceId}/schedules/${fakeScheduleId}`,
          getHeaders()
        );
        throw new Error('Request should have failed with 404');
      } catch (error) {
        expect(error.response.status).to.equal(404);
        expect(error.response.data).to.have.property('message', 'Расписание не найдено.');
      }
    });


    describe('Schedules API - sensor_periodic type', () => {
      let sensorDeviceId;
    
      before(async () => {
        // Создаём сенсорное устройство
        const deviceData = {
          type: 'sensor',
          name: 'Periodic Sensor Test',
          location: 'Test Location',
          module: 'test_sensor_basic',
          port: 9991,
          interface_type: 'USB', // Добавлено обязательное поле
          performance: 100,
        };
    
        const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
        expect(res.status).to.equal(201);
        sensorDeviceId = res.data.id;
      });
    
      after(async () => {
        // Удаляем устройство
        await axios.delete(`${API_URL}/devices/${sensorDeviceId}`, getHeaders());
      });
    
      it('should create sensor_periodic schedule with valid interval', async () => {
        const scheduleData = {
          schedule_type: 'sensor_periodic',
          interval: 10, // раз в 10 секунд
        };
    
        const response = await axios.post(
          `${API_URL}/devices/${sensorDeviceId}/schedules`,
          scheduleData,
          getHeaders()
        );
    
        expect(response.status).to.equal(201);
        expect(response.data).to.have.property('message', 'Расписание создано.');
        expect(response.data.schedule).to.have.property('schedule_type', 'sensor_periodic');
        expect(response.data.schedule).to.have.property('interval', 10);
      });
    
      it('should fail to create sensor_periodic schedule without interval', async () => {
        const scheduleData = {
          schedule_type: 'sensor_periodic',
          // нет interval
        };
    
        try {
          await axios.post(
            `${API_URL}/devices/${sensorDeviceId}/schedules`,
            scheduleData,
            getHeaders()
          );
          throw new Error('Request should have failed with 400');
        } catch (error) {
          expect(error.response.status).to.equal(400);
          expect(error.response.data).to.have.property('message');
          expect(error.response.data.message).to.match(/Для "sensor_periodic" необходимо указать положительный "interval"/);
        }
      });
    });
    

    it('should return 403 if schedule does not belong to the device', async () => {
      // Создание другого устройства
      const otherDeviceData = {
        type: 'lamp',
        name: 'Other Lamp',
        location: 'Other Location',
        module: 'test_lamp_basic',
        port: 3456,
        interface_type: 'USB', // Добавлено обязательное поле
        performance: 1200,
      };

      const otherRes = await axios.post(`${API_URL}/devices`, otherDeviceData, getHeaders());
      expect(otherRes.status).to.equal(201);
      const otherDeviceId = otherRes.data.id;

      // Создание расписания для первого устройства
      const scheduleData = {
        schedule_type: 'interval',
        interval: 30,
        volume: 300,
      };

      const scheduleRes = await axios.post(
        `${API_URL}/devices/${createdDeviceId}/schedules`,
        scheduleData,
        getHeaders()
      );
      expect(scheduleRes.status).to.equal(201);
      const scheduleId = scheduleRes.data.schedule.id;

      // Попытка удалить расписание через другое устройство
      try {
        await axios.delete(
          `${API_URL}/devices/${otherDeviceId}/schedules/${scheduleId}`,
          getHeaders()
        );
        throw new Error('Request should have failed with 403');
      } catch (error) {
        expect(error.response.status).to.equal(403);
        expect(error.response.data).to.have.property('message', 'Недостаточно прав для удаления этого расписания.');
      }

      // Очистка
      await axios.delete(`${API_URL}/devices/${createdDeviceId}/schedules/${scheduleId}`, getHeaders());
      await axios.delete(`${API_URL}/devices/${otherDeviceId}`, getHeaders());
    });
  });

  // Очистка после тестов
  after(async () => {
    // Если расписание не было удалено в тестах, удалить его
    if (createdScheduleId) {
      try {
        await axios.delete(`${API_URL}/devices/${createdDeviceId}/schedules/${createdScheduleId}`, getHeaders());
      } catch (err) {
        // Игнорируем ошибки
      }
    }

    await axios.delete(`${API_URL}/devices/${createdDeviceId}`, getHeaders());
  });
});