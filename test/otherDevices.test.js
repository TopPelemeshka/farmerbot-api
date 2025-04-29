// Файл: test/otherDevices.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';
const ADMIN_KEY = 'cucumber'; // Используем ключ с правами admin или management

function getHeaders(apiKey = ADMIN_KEY) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

describe('Other Devices API', () => {
  let createdOtherDeviceId;
  const otherDeviceModule = 'chemical_sprayer_v1'; // Имя файла модуля без .js

  // Создание и активация устройства типа 'other' перед тестами
  before(async function() { // Используем function(), чтобы был доступен this.timeout
    this.timeout(10000); // Увеличиваем таймаут для before all хука

    const deviceData = {
      type: 'other', // Новый тип
      name: 'Химический Распылитель V1',
      location: 'Секция А',
      module: otherDeviceModule, // Указываем наш новый модуль
      interface_type: 'GPIO', // Пример интерфейса
      interface_config: {     // Пример конфигурации GPIO
          gpio_pin: 20,
          pin_mode: 'output'
      }
      // performance не требуется для типа 'other' по умолчанию
    };

    try {
      // Создаем устройство
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
      expect(res.status).to.equal(201);
      expect(res.data).to.have.property('id');
      expect(res.data.type).to.equal('other');
      expect(res.data.module).to.equal(otherDeviceModule);
      createdOtherDeviceId = res.data.id;
      console.log(`Создано устройство типа 'other' с ID: ${createdOtherDeviceId}`);

      // Активируем созданное устройство
      const activateRes = await axios.patch(
        `${API_URL}/devices/${createdOtherDeviceId}/activate`,
        {},
        getHeaders()
      );
      expect(activateRes.status).to.equal(200);
      expect(activateRes.data.device.is_active).to.be.true;
      console.log(`Устройство ${createdOtherDeviceId} успешно активировано.`);

    } catch (error) {
      console.error("Ошибка в before all:", error.response?.status, error.response?.data || error.message);
      console.error("Отправляемые данные:", JSON.stringify(deviceData, null, 2));
      throw error; // Прерываем тесты, если подготовка не удалась
    }
  });

  // Удаление устройства после тестов
  after(async () => {
    if (createdOtherDeviceId) {
      try {
        await axios.delete(`${API_URL}/devices/${createdOtherDeviceId}`, getHeaders());
        console.log(`Удалено устройство типа 'other' с ID: ${createdOtherDeviceId}`);
      } catch (error) {
        console.error("Ошибка при удалении 'other' устройства:", error.response?.data || error.message);
      }
    }
  });

  // Тест отправки кастомной команды
  it('should send a custom command (startSpraying) to the "other" device', async function() {
      this.timeout(8000); // Устанавливаем таймаут теста больше, чем задержка (5с + запас)

      const commandData = {
        command_type: 'startSpraying', // Имя функции в модуле
        parameters: {
          duration: 5, // Параметр для функции startSpraying
          chemical_type: 'insecticide'
        }
      };

      const response = await axios.post(
        `${API_URL}/devices/${createdOtherDeviceId}/commands`,
        commandData,
        getHeaders()
      );

      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('message', 'Команда отправлена.');
      expect(response.data).to.have.property('command');
      expect(response.data.command).to.have.property('command_type', 'startSpraying');
      expect(response.data.command).to.have.property('parameters');
      expect(response.data.command.parameters).to.deep.equal(commandData.parameters);

      // Даем воркеру время на обработку + выполнение команды
      await new Promise(resolve => setTimeout(resolve, 6000)); // Ждем 6 секунд

       // Проверяем историю операций, чтобы убедиться, что команда выполнилась успешно
       const historyRes = await axios.get(`${API_URL}/devices/${createdOtherDeviceId}/history?limit=1`, getHeaders());
       expect(historyRes.status).to.equal(200);
       expect(historyRes.data.operations).to.be.an('array').that.is.not.empty; // Убедимся, что массив не пуст
       const lastOp = historyRes.data.operations[0];

       // Убедимся что это именно наша команда (на всякий случай)
       // Лучше сравнивать command_id, если он есть в ответе команды
       if (response.data.command && lastOp.command_id === response.data.command.command_id) {
           expect(lastOp.success).to.be.true; // Ожидаем успешное выполнение
           expect(lastOp.status_data).to.have.property('success', true);
           expect(lastOp.status_data.message).to.include(`Распыление ${commandData.parameters.chemical_type} завершено за ${commandData.parameters.duration} секунд`);
       } else {
           console.warn("Последняя операция в истории не совпадает с отправленной командой startSpraying или ID команды не вернулся");
           // Можно добавить более строгую проверку, если нужно, или проверить тип операции
           expect(lastOp.operation_type).to.equal('other');
           expect(lastOp.success).to.be.true;
       }
  });

  // Тест отправки другой кастомной команды
  it('should send another custom command (getSprayerStatus) to the "other" device', async function() {
    this.timeout(3000); // Увеличиваем таймаут

    const commandData = {
      command_type: 'getSprayerStatus', // Другая функция из модуля
      parameters: {} // Нет параметров для этой команды
    };

    const response = await axios.post(
      `${API_URL}/devices/${createdOtherDeviceId}/commands`,
      commandData,
      getHeaders()
    );

    expect(response.status).to.equal(200);
    expect(response.data).to.have.property('message', 'Команда отправлена.');
    expect(response.data.command).to.have.property('command_type', 'getSprayerStatus');

    // Даем воркеру время на обработку
    await new Promise(resolve => setTimeout(resolve, 1500)); // Увеличим немного задержку

    // Проверяем историю операций
     const historyRes = await axios.get(`${API_URL}/devices/${createdOtherDeviceId}/history?limit=1`, getHeaders());
     expect(historyRes.status).to.equal(200);
     expect(historyRes.data.operations).to.be.an('array').that.is.not.empty;
     const lastOp = historyRes.data.operations[0];

     if (response.data.command && lastOp.command_id === response.data.command.command_id) {
         expect(lastOp.success).to.be.true; // Ожидаем успех
         expect(lastOp.status_data).to.have.property('is_spraying');
         expect(lastOp.status_data).to.have.property('chemical_level_percent');
     } else {
         console.warn("Последняя операция в истории не совпадает с отправленной командой getSprayerStatus или ID команды не вернулся");
         expect(lastOp.operation_type).to.equal('other');
         expect(lastOp.success).to.be.true;
     }
  });

  // Тест отправки несуществующей кастомной команды
  it('should record failure for non-existent custom command', async function() {
    this.timeout(3000); // Увеличиваем таймаут

     const commandData = {
       command_type: 'nonExistentCommand', // Этой функции нет в модуле
       parameters: {}
     };

     const response = await axios.post(
        `${API_URL}/devices/${createdOtherDeviceId}/commands`,
        commandData,
        getHeaders()
     );
     expect(response.status).to.equal(200);

     // Даем воркеру время на попытку обработки
     await new Promise(resolve => setTimeout(resolve, 1500)); // Увеличим немного задержку

     // Проверяем историю операций
     const historyRes = await axios.get(`${API_URL}/devices/${createdOtherDeviceId}/history?limit=1`, getHeaders());
     expect(historyRes.status).to.equal(200);
     expect(historyRes.data.operations).to.be.an('array').that.is.not.empty; // Проверяем, что массив не пустой
     const lastOp = historyRes.data.operations[0];
     expect(lastOp.success).to.be.false; // Ожидаем неудачу
     expect(lastOp.status_data).to.have.property('error');
     expect(lastOp.status_data.error).to.include('не экспортирует функцию "nonExistentCommand"');
   });

  // Тест: Попытка отправить стандартную команду (getData) устройству 'other'
  it('should record failure when sending a standard command (getData) to an "other" device', async function() {
    this.timeout(3000); // Увеличиваем таймаут

    const commandData = {
      command_type: 'getData', // Этой функции нет в модуле chemical_sprayer_v1
      parameters: {}
    };

     const response = await axios.post(
        `${API_URL}/devices/${createdOtherDeviceId}/commands`,
        commandData,
        getHeaders()
     );
     expect(response.status).to.equal(200);

     // Даем воркеру время на попытку обработки
     await new Promise(resolve => setTimeout(resolve, 1500)); // Увеличим немного задержку

     // Проверяем историю операций
     const historyRes = await axios.get(`${API_URL}/devices/${createdOtherDeviceId}/history?limit=1`, getHeaders());
     expect(historyRes.status).to.equal(200);
     expect(historyRes.data.operations).to.be.an('array').that.is.not.empty; // Проверяем, что массив не пуст
     const lastOp = historyRes.data.operations[0];
     expect(lastOp.success).to.be.false; // Ожидаем неудачу
     expect(lastOp.status_data).to.have.property('error');
     expect(lastOp.status_data.error).to.include('не экспортирует функцию "getData"');
  });

   // Тест для GET /devices/modules
   it('should list modules for the "other" type in GET /devices/modules', async () => {
     const res = await axios.get(`${API_URL}/devices/modules`, getHeaders());
     expect(res.status).to.equal(200);
     expect(res.data).to.be.an('object');
     // Проверяем наличие типа 'other' и нашего модуля в нем
     expect(res.data).to.have.property('other').that.is.an('array');
     expect(res.data.other).to.include(otherDeviceModule);
   });

});