// Файл: src/modules/other/test_chemical_sprayer.js
const logger = require('../../utils/logger');

// --- Обработчики команд ---

const startSprayingHandler = async (device, parameters, interfaceInfo) => {
  const duration = parameters?.duration || 10; // Используем ?. для безопасного доступа
  const chemicalType = parameters?.chemical_type || 'default';

  const gpioPin = interfaceInfo.config?.gpio_pin;
  if (gpioPin === undefined && interfaceInfo.type === 'GPIO') { // Проверяем пин только для GPIO
    // Логируем предупреждение, но не прерываем выполнение, если тип интерфейса другой
    logger.warn(`[SPRAYER_V1] Для устройства ${device.id} с GPIO интерфейсом не указан gpio_pin в конфигурации.`);
    // В реальном приложении здесь могла бы быть ошибка, но для теста допустим
    // throw new Error('Номер GPIO пина не указан в конфигурации интерфейса (gpio_pin)');
  }

  logger.info(`[SPRAYER_V1] Запуск распыления для ${device.id} на ${duration} секунд. Тип: ${chemicalType}. Интерфейс: ${interfaceInfo.type}`);

  // --- Здесь логика взаимодействия с железом ---
  if (interfaceInfo.type === 'GPIO' && gpioPin !== undefined) {
       console.log(`[SPRAYER_V1] >>> Управление GPIO пином ${gpioPin}. Команда: SPRAY_START, DURATION=${duration}, TYPE=${chemicalType}`);
       // Код для управления GPIO (например, используя библиотеку onoff или pigpio)
       // await setGpioPinHigh(gpioPin); // Пример
       logger.debug(`[SPRAYER_V1] GPIO Pin ${gpioPin} -> HIGH (simulated)`);
  } else {
       console.log(`[SPRAYER_V1] >>> Отправка команды через ${interfaceInfo.type}. Команда: SPRAY_START, DURATION=${duration}, TYPE=${chemicalType}`);
       // Код для отправки команды через другой интерфейс
       logger.debug(`[SPRAYER_V1] Sending command via ${interfaceInfo.type} (simulated)`);
  }
  await new Promise(resolve => setTimeout(resolve, 100)); // Имитация отправки
  // ---

  // Имитация работы распылителя
  await new Promise(resolve => setTimeout(resolve, duration * 1000));

  // --- Логика выключения после завершения ---
   if (interfaceInfo.type === 'GPIO' && gpioPin !== undefined) {
       console.log(`[SPRAYER_V1] >>> Выключение GPIO пина ${gpioPin}.`);
       // await setGpioPinLow(gpioPin); // Пример
       logger.debug(`[SPRAYER_V1] GPIO Pin ${gpioPin} -> LOW (simulated)`);
   } else {
       console.log(`[SPRAYER_V1] >>> Отправка команды SPRAY_STOP через ${interfaceInfo.type}.`);
       logger.debug(`[SPRAYER_V1] Sending SPRAY_STOP via ${interfaceInfo.type} (simulated)`);
   }
  // ---

  logger.info(`[SPRAYER_V1] Распыление для ${device.id} завершено.`);

  // Возвращаем объект, который будет сохранен в status_data
  return {
    success: true,
    message: `Распыление ${chemicalType} завершено за ${duration} секунд.`,
    endTime: new Date().toISOString()
  };
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
  const gpioPin = interfaceInfo.config?.gpio_pin;
  // Проверка пина не обязательна для getStatus, если статус получается иначе

  logger.info(`[SPRAYER_V1] Запрос статуса для ${device.id}. Интерфейс: ${interfaceInfo.type}`);

  // --- Здесь логика взаимодействия с железом для получения статуса ---
  let isSpraying = false;
  let remainingChemical = 0;
  if (interfaceInfo.type === 'GPIO' && gpioPin !== undefined) {
      console.log(`[SPRAYER_V1] >>> Чтение статуса с пина ${gpioPin}. Команда: GET_STATUS`);
      // isSpraying = await readGpioPin(gpioPin); // Пример чтения состояния пина
      isSpraying = Math.random() > 0.8; // Имитация
      logger.debug(`[SPRAYER_V1] GPIO Pin ${gpioPin} status read (simulated): ${isSpraying}`);
  } else {
      console.log(`[SPRAYER_V1] >>> Запрос статуса через ${interfaceInfo.type}. Команда: GET_STATUS`);
       isSpraying = Math.random() > 0.8; // Имитация
       logger.debug(`[SPRAYER_V1] Status request via ${interfaceInfo.type} (simulated): ${isSpraying}`);
  }
  remainingChemical = Math.floor(Math.random() * 100); // Имитация остатка
  await new Promise(resolve => setTimeout(resolve, 50)); // Имитация запроса
  // ---

  // Возвращаем объект, который будет сохранен в status_data
  const status = {
    is_spraying: isSpraying,
    chemical_level_percent: remainingChemical,
    interface_type: interfaceInfo.type,
    last_check: new Date().toISOString()
  };

  logger.info(`[SPRAYER_V1] Статус ${device.id}: ${JSON.stringify(status)}`);
  return status;
};

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Модуль управления химическим распылителем v1. Поддерживает запуск распыления на заданное время и получение статуса.",
  dataFields: [
    { name: 'is_spraying', type: 'boolean', description: 'Распыляет ли в данный момент' },
    { name: 'chemical_level_percent', type: 'number', description: 'Уровень химиката (имитация)', unit: '%' }
    // Поля 'success' и 'message' из ответа команды не добавляем как dataFields для триггеров
  ],
  commands: {
    startSpraying: {
      description: "Запускает распыление химиката на указанное время.",
      parameters: [
        { name: "duration", type: "number", description: "Длительность распыления в секундах", required: false, default: 10 },
        { name: "chemical_type", type: "string", description: "Тип распыляемого химиката (для логирования)", required: false, default: "default" }
      ],
      handler: startSprayingHandler
    },
    getStatus: {
      description: "Получает текущий статус распылителя (распыляет ли, уровень химиката).",
      parameters: [],
      handler: getStatusHandler
    }
  }
};