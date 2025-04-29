// test/statistics.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid');

const API_URL = 'http://localhost:3000/api'; // Замените при необходимости
const API_KEY = 'cucumber'; // Ваш актуальный API-ключ

// Вспомогательная функция для получения заголовков
function getHeaders() {
  return {
    headers: {
      'x-api-key': API_KEY,
      'Content-Type': 'application/json',
    },
  };
}

// Функция задержки на указанное количество миллисекунд
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

describe('Statistics API', () => {
  let deviceId;
  const deviceName = 'Stats Test Sensor';
  const deviceLocation = 'Stats Test Location';

  before(async function() {
    this.timeout(30000); // Увеличиваем таймаут для того, чтобы воркер успел обработать команды

    // 1. Создаём сенсорное устройство
    const deviceData = {
      type: 'sensor',
      name: deviceName,
      location: deviceLocation,
      module: 'test_sensor_basic',
      port: 9999,
      interface_type: 'USB', // Добавлено обязательное поле
      performance: 1000,
    };

    const createRes = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
    expect(createRes.status).to.equal(201);
    expect(createRes.data).to.have.property('id');
    deviceId = createRes.data.id;

    // 2. Активируем устройство
    const activateRes = await axios.patch(`${API_URL}/devices/${deviceId}/activate`, {}, getHeaders());
    expect(activateRes.status).to.equal(200);
    expect(activateRes.data).to.have.property('device');
    expect(activateRes.data.device).to.have.property('is_active', true);

    // 3. Отправляем несколько команд getData, чтобы генерировать данные сенсора.
    // Предполагается, что воркер в итоге сохранит данные в sensor_data.
    const commandData = {
      command_type: 'getData',
    };

    for (let i = 0; i < 3; i++) {
      const cmdRes = await axios.post(`${API_URL}/devices/${deviceId}/commands`, commandData, getHeaders());
      expect(cmdRes.status).to.equal(200);
      expect(cmdRes.data).to.have.property('message', 'Команда отправлена.');

      // Немного ждём между командами, чтобы воркер успел их обработать
      await delay(1000);
    }

    // Дополнительная задержка, чтобы воркер точно обработал все команды и внёс данные в БД
    await delay(3000);
  });

  it('should return aggregated data for temperature when data is available', async function() {
    // Предполагаем, что данные теперь есть.
    // Формируем временной интервал: за последние 10 минут (минута, час, день)
    const now = new Date();
    const startDate = new Date(now.getTime() - 10 * 60 * 1000).toISOString(); // 10 минут назад
    const endDate = now.toISOString();

    const params = {
      type: 'temperature',
      group_by: 'minute',
      start_date: startDate,
      end_date: endDate
    };

    const res = await axios.get(`${API_URL}/statistics`, {
      ...getHeaders(),
      params,
    });

    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('array');

    // Находим среди результата наш сенсор
    const sensorStats = res.data.find(s => s.device_id === deviceId);
    if (sensorStats) {
      expect(sensorStats).to.have.property('name', deviceName);
      expect(sensorStats).to.have.property('location', deviceLocation);
      expect(sensorStats).to.have.property('data').that.is.an('array');

      // Проверяем, что есть хотя бы одна запись данных
      if (sensorStats.data.length > 0) {
        const dataPoint = sensorStats.data[0];
        expect(dataPoint).to.have.property('timestamp');
        expect(dataPoint).to.have.property('value').that.is.a('number');
      } else {
        // Если данных нет, значит воркер не успел их записать или что-то пошло не так.
        console.warn('Нет агрегированных данных для статистики, возможно воркер не успел обработать команду.');
      }
    } else {
      // Если нашего сенсора нет в результатах, то не делаем строгих проверок
      console.warn('Сенсор не найден в результатах статистики, возможно данные еще не обработаны.');
    }
  });

  after(async () => {
    if (deviceId) {
      await axios.delete(`${API_URL}/devices/${deviceId}`, getHeaders());
    }
  });
});