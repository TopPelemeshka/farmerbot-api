// test/otherDevices.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;
const { v4: uuidv4 } = require('uuid'); // Импортируем uuidv4

const API_URL = 'http://localhost:3000/api';
const ADMIN_KEY = 'cucumber';

function getHeaders(apiKey = ADMIN_KEY) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

// --- Вспомогательная функция для повторной проверки истории (ОБНОВЛЕННАЯ с логгированием) ---
/**
 * Пытается найти запись операции в истории с заданным command_id.
 * Делает несколько попыток с задержкой.
 * @param {string} deviceId - ID устройства
 * @param {string} commandId - ID искомой команды
 * @param {number} maxRetries - Максимальное количество попыток
 * @param {number} initialDelayMs - Начальная задержка перед первой попыткой
 * @param {number} retryDelayMs - Задержка между последующими попытками
 * @returns {Promise<Object|null>} - Найденная запись операции или null
 */
async function findOperationInHistoryWithRetry(deviceId, commandId, maxRetries = 8, initialDelayMs = 1000, retryDelayMs = 2000) { // Увеличены задержки и попытки
    console.log(`[Test Helper] Ищем операцию с command_id=${commandId} для устройства ${deviceId}...`);
    // Начальная задержка перед первым запросом
    await new Promise(resolve => setTimeout(resolve, initialDelayMs));

    for (let i = 0; i < maxRetries; i++) {
        console.log(`[Test Helper] Попытка ${i + 1}/${maxRetries} для поиска ${commandId}`);
        try {
            // Увеличим limit на всякий случай
            const historyRes = await axios.get(`${API_URL}/devices/${deviceId}/history?limit=50`, getHeaders());
            if (historyRes.status === 200 && historyRes.data.operations) {
                // ---- ЛОГГИРОВАНИЕ ПОЛУЧЕННОЙ ИСТОРИИ ----
                console.log(`[Test Helper] Попытка ${i + 1}: Получено ${historyRes.data.operations.length} записей истории.`);
                if (historyRes.data.operations.length > 0) {
                     // Используем map для получения command_id и filter для удаления null/undefined
                     const foundIds = historyRes.data.operations
                                        .map(op => op.command_id)
                                        .filter(id => id != null) // Удаляем null или undefined ID
                                        .join(', ') || 'нет валидных ID';
                     console.log(`[Test Helper] Попытка ${i + 1}: Найденные ID: [${foundIds}]`);
                }
                // ---- ----

                const operation = historyRes.data.operations.find(op => op.command_id === commandId);
                if (operation) {
                    console.log(`[Test Helper] Операция ${commandId} НАЙДЕНА на попытке ${i + 1}.`);
                    return operation; // Найдено!
                } else {
                    const foundIds = historyRes.data.operations
                                       .map(op => op.command_id)
                                       .filter(id => id != null)
                                       .join(', ') || 'нет валидных ID';
                    console.log(`[Test Helper] Операция ${commandId} не найдена. Найденные ID: [${foundIds}]`);
                }
            } else {
                 console.warn(`[Test Helper] Не удалось получить историю на попытке ${i+1}: статус ${historyRes.status}`);
            }
        } catch (error) {
             console.warn(`[Test Helper] Ошибка при получении истории (попытка ${i + 1}): ${error.response?.status || error.message}`);
        }

        if (i < maxRetries - 1) {
             console.log(`[Test Helper] Повтор через ${retryDelayMs} мс...`);
             await new Promise(resolve => setTimeout(resolve, retryDelayMs));
        }
    }
    console.error(`[Test Helper] Операция ${commandId} НЕ НАЙДЕНА после ${maxRetries} попыток.`);
    return null; // Не найдено после всех попыток
}
// --- Конец вспомогательной функции ---


describe('Other Devices API', () => {
  let createdOtherDeviceId = null; // Инициализируем null
  const otherDeviceModule = 'test_chemical_sprayer';
  const deviceName = `Test Sprayer ${Date.now()}`; // Уникальное имя для каждого запуска

  // Создание и активация устройства перед тестами
  before(async function() {
    this.timeout(25000); // Увеличен таймаут
    const deviceData = {
        type: 'other',
        name: deviceName, // Используем уникальное имя
        location: 'Секция А Test',
        module: otherDeviceModule,
        interface_type: 'GPIO',
        interface_config: { gpio_pin: 20, pin_mode: 'output' }
    };
    try {
      // Очистка старых устройств с таким же именем
      try {
          const getRes = await axios.get(`${API_URL}/devices`, getHeaders());
          const oldDevices = getRes.data.filter(d => d.name === deviceData.name);
          if (oldDevices.length > 0) {
              console.log(`Найдены старые устройства (${oldDevices.length}), удаляем...`);
              await Promise.all(oldDevices.map(dev => axios.delete(`${API_URL}/devices/${dev.id}`, getHeaders())));
          }
           // Очищаем базу OperationHistory перед началом тестов
           console.log("Очистка таблицы OperationHistory...");
           const clearDbRes = await axios.post(`${API_URL}/test/clear-history`, {}, getHeaders()); // Предполагаемый тестовый эндпоинт
           console.log("Таблица OperationHistory очищена.");

      } catch(e) {
            // Если эндпоинт очистки не существует или произошла ошибка, просто логируем
            console.warn("Не удалось проверить/удалить старое устройство или очистить историю:", e.response?.data?.message || e.message);
      }

      // Создание нового устройства
      const res = await axios.post(`${API_URL}/devices`, deviceData, getHeaders());
      expect(res.status).to.equal(201);
      createdOtherDeviceId = res.data.id;
      console.log(`Создано устройство типа 'other' с ID: ${createdOtherDeviceId}`);
      const activateRes = await axios.patch(`${API_URL}/devices/${createdOtherDeviceId}/activate`, {}, getHeaders());
      expect(activateRes.status).to.equal(200);
      console.log(`Устройство ${createdOtherDeviceId} успешно активировано.`);
      // Добавим паузу после активации
      await new Promise(resolve => setTimeout(resolve, 1000));
    } catch (error) {
      console.error("Критическая ошибка в before all:", error.response?.status, error.response?.data || error.message);
      // Если ошибка при создании, устанавливаем ID в null, чтобы after не пытался удалить
      createdOtherDeviceId = null;
      throw error; // Прерываем выполнение тестов
    }
  });

  // Удаление устройства после тестов
  after(async function() { // Увеличиваем таймаут для after hook
      this.timeout(10000);
      if (createdOtherDeviceId) {
          try {
              await axios.delete(`${API_URL}/devices/${createdOtherDeviceId}`, getHeaders());
              console.log(`Удалено устройство типа 'other' с ID: ${createdOtherDeviceId}`);
          } catch (error) {
              if (!error.response || error.response.status !== 404) {
                   console.error("Ошибка при удалении 'other' устройства:", error.response?.data || error.message);
              } else {
                  console.log(`Устройство ${createdOtherDeviceId} уже было удалено.`);
              }
          }
      }
  });

  it('should send a custom command (startSpraying) to the "other" device', async function() {
      this.timeout(25000); // Увеличиваем общий таймаут теста
      const commandData = { command_type: 'startSpraying', parameters: { duration: 5, chemical_type: 'insecticide' } };

      // Генерируем уникальный command_id для этого теста
      const commandId = uuidv4();
      const commandPayload = { ...commandData, command_id: commandId }; // Добавляем ID в тело запроса (если API это поддерживает)
                                                                        // Если нет, то полагаемся на ID, возвращаемый API

      console.log(`[Test startSpraying] Отправка команды с ID: ${commandId}`);
      const response = await axios.post(`${API_URL}/devices/${createdOtherDeviceId}/commands`, commandPayload, getHeaders());
      expect(response.status).to.equal(200);
      expect(response.data).to.have.property('command');
      // Важно: используем command_id из ответа API, так как он может отличаться от сгенерированного нами
      const returnedCommandId = response.data.command.command_id;
       expect(returnedCommandId).to.be.a('string'); // Убедимся, что ID вернулся
       console.log(`[Test startSpraying] API вернул command_id: ${returnedCommandId}`);

      // Используем commandId, возвращенный API, для поиска в истории
      const executedOp = await findOperationInHistoryWithRetry(createdOtherDeviceId, returnedCommandId, 8, 1500, 2000);

      expect(executedOp, `Операция с command_id=${returnedCommandId} не найдена в истории`).to.exist;
      if(executedOp) {
          expect(executedOp.success, `Операция ${returnedCommandId} должна быть успешной`).to.be.true;
          expect(executedOp.status_data).to.have.property('success', true);
          expect(executedOp.status_data.message).to.include(`Распыление ${commandData.parameters.chemical_type} завершено за ${commandData.parameters.duration} секунд`);
      }
  });

  it('should send another custom command (getStatus) to the "other" device', async function() {
    this.timeout(20000);
    const commandData = { command_type: 'getStatus', parameters: {} };
    const commandId = uuidv4(); // Генерируем ID
    const commandPayload = { ...commandData, command_id: commandId };

    console.log(`[Test getStatus] Отправка команды с ID: ${commandId}`);
    const response = await axios.post(`${API_URL}/devices/${createdOtherDeviceId}/commands`, commandPayload, getHeaders());
    expect(response.status).to.equal(200);
    const returnedCommandId = response.data.command.command_id;
    console.log(`[Test getStatus] API вернул command_id: ${returnedCommandId}`);

    const executedOp = await findOperationInHistoryWithRetry(createdOtherDeviceId, returnedCommandId); // Ищем по ID из ответа

    expect(executedOp, `Операция getStatus с command_id=${returnedCommandId} не найдена в истории`).to.exist;
    if (executedOp) {
        expect(executedOp.success, `Операция getStatus ${returnedCommandId} должна быть успешной`).to.be.true;
        expect(executedOp.status_data).to.have.property('is_spraying');
        expect(executedOp.status_data).to.have.property('chemical_level_percent');
    }
  });

  it('should record failure for non-existent custom command', async function() {
    this.timeout(20000);
     const commandData = { command_type: 'nonExistentCommand', parameters: {} };
     const commandId = uuidv4();
     const commandPayload = { ...commandData, command_id: commandId };

     console.log(`[Test nonExistent] Отправка команды с ID: ${commandId}`);
     const response = await axios.post(`${API_URL}/devices/${createdOtherDeviceId}/commands`, commandPayload, getHeaders());
     expect(response.status).to.equal(200);
     const returnedCommandId = response.data.command.command_id;
     console.log(`[Test nonExistent] API вернул command_id: ${returnedCommandId}`);

     const executedOp = await findOperationInHistoryWithRetry(createdOtherDeviceId, returnedCommandId);

     expect(executedOp, `Операция nonExistentCommand с command_id=${returnedCommandId} не найдена в истории`).to.exist;
     if (executedOp) {
        expect(executedOp.success, `Операция nonExistentCommand ${returnedCommandId} должна быть неуспешной`).to.be.false;
        expect(executedOp.status_data).to.have.property('error');
        expect(executedOp.status_data.error).to.include('Команда "nonExistentCommand" не найдена или не является функцией');
     }
   });

  it('should record failure when sending a standard command (getData) to an "other" device', async function() {
    this.timeout(20000);
    const commandData = { command_type: 'getData', parameters: {} };
     const commandId = uuidv4();
     const commandPayload = { ...commandData, command_id: commandId };

     console.log(`[Test getDataOther] Отправка команды с ID: ${commandId}`);
     const response = await axios.post(`${API_URL}/devices/${createdOtherDeviceId}/commands`, commandPayload, getHeaders());
     expect(response.status).to.equal(200);
     const returnedCommandId = response.data.command.command_id;
     console.log(`[Test getDataOther] API вернул command_id: ${returnedCommandId}`);

     const executedOp = await findOperationInHistoryWithRetry(createdOtherDeviceId, returnedCommandId);

     expect(executedOp, `Операция getData с command_id=${returnedCommandId} не найдена в истории`).to.exist;
      if (executedOp) {
         expect(executedOp.success, `Операция getData ${returnedCommandId} должна быть неуспешной`).to.be.false;
         expect(executedOp.status_data).to.have.property('error');
         expect(executedOp.status_data.error).to.include('Команда "getData" не найдена или не является функцией');
      }
  });

   it('should list modules for the "other" type in GET /devices/modules', async () => {
     const res = await axios.get(`${API_URL}/devices/modules`, getHeaders());
     expect(res.status).to.equal(200);
     expect(res.data).to.be.an('object');
     expect(res.data).to.have.property('other').that.is.an('array');
     expect(res.data.other).to.include(otherDeviceModule);
   });

}); // Конец describe