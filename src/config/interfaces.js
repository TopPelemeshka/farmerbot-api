// src/config/interfaces.js

/**
 * Конфигурация доступных интерфейсов подключения для устройств
 */
const interfacesConfig = {
  // USB-интерфейс (прямое подключение устройств через USB)
  USB: {
    description: 'Подключение устройства напрямую через USB-порт',
    hasPort: false,
    configFields: [],
    globalConfig: {},
  },
  
  // COM-порт (для устройств, подключающихся через последовательный порт)
  COM: {
    description: 'Подключение устройства через COM-порт (например, Arduino)',
    hasPort: true,
    configFields: [
      {
        name: 'com_port',
        type: 'string',
        description: 'Номер COM-порта, к которому подключено устройство (например, COM3, /dev/ttyUSB0)',
        required: true
      },
      {
        name: 'baud_rate',
        type: 'number',
        description: 'Скорость передачи данных (бод)',
        required: true,
        default: 9600,
        options: [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200]
      },
      {
        name: 'data_bits',
        type: 'number',
        description: 'Биты данных',
        required: false,
        default: 8,
        options: [5, 6, 7, 8]
      },
      {
        name: 'parity',
        type: 'string',
        description: 'Контроль четности',
        required: false,
        default: 'none',
        options: ['none', 'even', 'odd', 'mark', 'space']
      },
      {
        name: 'stop_bits',
        type: 'number',
        description: 'Стоповые биты',
        required: false,
        default: 1,
        options: [1, 1.5, 2]
      }
    ],
    globalConfig: {},
  },
  
  // RS485 (промышленная шина, подходит для удаленных устройств)
  RS485: {
    description: 'Подключение устройства через шину RS-485',
    hasPort: true,
    configFields: [
      {
        name: 'device_address',
        type: 'number',
        description: 'Адрес устройства на шине RS-485 (1-255)',
        required: true,
        min: 1,
        max: 255
      },
      {
        name: 'protocol',
        type: 'string',
        description: 'Протокол обмена данными',
        required: false,
        default: 'modbus',
        options: ['modbus', 'custom']
      }
    ],
    globalConfig: {
      adapter_port: 'COM14',
      baud_rate: 9600,
      parity: 'none',
      stop_bits: 1,
      data_bits: 8,
      timeout: 5000 // Таймаут в миллисекундах
    },
  },
  
  // GPIO (прямое подключение к пинам Raspberry Pi)
  GPIO: {
    description: 'Прямое подключение к GPIO-пинам Raspberry Pi',
    hasPort: true,
    configFields: [
      {
        name: 'pin_mode',
        type: 'string',
        description: 'Режим работы GPIO пина',
        required: true,
        default: 'output',
        options: ['input', 'output', 'pwm']
      },
      {
        name: 'pull_up_down',
        type: 'string',
        description: 'Подтяжка пина',
        required: false,
        default: 'none',
        options: ['none', 'pull_up', 'pull_down']
      }
    ],
    globalConfig: {},
  },
  
  // I2C (для различных датчиков и устройств)
  I2C: {
    description: 'Подключение через шину I2C (для датчиков и микросхем)',
    hasPort: false,
    configFields: [
      {
        name: 'i2c_address',
        type: 'string',
        description: 'I2C адрес устройства в шестнадцатеричном формате (например, 0x76)',
        required: true
      },
      {
        name: 'i2c_bus',
        type: 'number',
        description: 'Номер шины I2C',
        required: false,
        default: 1,
        options: [0, 1]
      }
    ],
    globalConfig: {},
  },
  
  // SPI (для высокоскоростных устройств)
  SPI: {
    description: 'Подключение через шину SPI (для высокоскоростных устройств)',
    hasPort: false,
    configFields: [
      {
        name: 'spi_device',
        type: 'number',
        description: 'Номер устройства SPI (CS пин)',
        required: true,
        default: 0,
        options: [0, 1, 2, 3]
      },
      {
        name: 'spi_speed',
        type: 'number',
        description: 'Скорость SPI в Гц',
        required: false,
        default: 1000000
      },
      {
        name: 'spi_mode',
        type: 'number',
        description: 'Режим SPI (0-3)',
        required: false,
        default: 0,
        options: [0, 1, 2, 3]
      }
    ],
    globalConfig: {},
  },
  
  // Bluetooth
  Bluetooth: {
    description: 'Беспроводное подключение через Bluetooth',
    hasPort: false,
    configFields: [
      {
        name: 'mac_address',
        type: 'string',
        description: 'MAC-адрес устройства Bluetooth (например, 00:11:22:33:44:55)',
        required: true
      },
      {
        name: 'service_uuid',
        type: 'string',
        description: 'UUID сервиса Bluetooth (для BLE)',
        required: false
      }
    ],
    globalConfig: {},
  },
  
  // WiFi
  WiFi: {
    description: 'Беспроводное подключение через WiFi',
    hasPort: false,
    configFields: [
      {
        name: 'ip_address',
        type: 'string',
        description: 'IP-адрес устройства',
        required: true
      },
      {
        name: 'port',
        type: 'number',
        description: 'Порт для подключения',
        required: true,
        default: 80
      },
      {
        name: 'protocol',
        type: 'string',
        description: 'Протокол связи',
        required: false,
        default: 'http',
        options: ['http', 'https', 'mqtt', 'tcp', 'udp']
      }
    ],
    globalConfig: {},
  },
  
  // Камера Raspberry Pi
  RaspberryPiCamera: {
    description: 'Камера для Raspberry Pi, подключенная через CSI-интерфейс',
    hasPort: false,
    configFields: [
      {
        name: 'resolution',
        type: 'string',
        description: 'Разрешение камеры (например, 1920x1080)',
        required: false,
        default: '1280x720'
      },
      {
        name: 'framerate',
        type: 'number',
        description: 'Частота кадров',
        required: false,
        default: 30
      },
      {
        name: 'rotation',
        type: 'number',
        description: 'Поворот изображения в градусах',
        required: false,
        default: 0,
        options: [0, 90, 180, 270]
      }
    ],
    globalConfig: {},
  },
  
  // Другое (для специфических устройств и подключений)
  Other: {
    description: 'Специфический или нестандартный интерфейс подключения',
    hasPort: true,
    configFields: [
      {
        name: 'custom_config',
        type: 'object',
        description: 'Пользовательская конфигурация в формате JSON',
        required: false
      }
    ],
    globalConfig: {},
  }
};

/**
 * Получить список доступных интерфейсов для фронтенда
 * @returns {Object} Информация о доступных интерфейсах
 */
const getAvailableInterfaces = () => {
  const interfaces = {};
  
  Object.keys(interfacesConfig).forEach(interfaceType => {
    interfaces[interfaceType] = {
      description: interfacesConfig[interfaceType].description,
      hasPort: interfacesConfig[interfaceType].hasPort,
      configFields: interfacesConfig[interfaceType].configFields
    };
  });
  
  return interfaces;
};

/**
 * Получить глобальную конфигурацию для указанного интерфейса
 * @param {string} interfaceType - Тип интерфейса
 * @returns {Object} Глобальная конфигурация
 */
const getInterfaceGlobalConfig = (interfaceType) => {
  if (interfacesConfig[interfaceType]) {
    return interfacesConfig[interfaceType].globalConfig || {};
  }
  return {};
};

/**
 * Проверка валидности конфигурации интерфейса
 * @param {string} interfaceType - Тип интерфейса
 * @param {Object} config - Конфигурация для проверки
 * @returns {Array} Массив ошибок или пустой массив, если конфигурация валидна
 */
const validateInterfaceConfig = (interfaceType, config) => {
  const errors = [];
  
  if (!interfacesConfig[interfaceType]) {
    errors.push(`Неизвестный тип интерфейса: ${interfaceType}`);
    return errors;
  }
  
  const { configFields } = interfacesConfig[interfaceType];
  
  if (!configFields || !Array.isArray(configFields)) {
    return errors;
  }
  
  configFields.forEach(field => {
    if (field.required && config && (config[field.name] === undefined || config[field.name] === null)) {
      errors.push(`Обязательное поле ${field.name} отсутствует в конфигурации интерфейса ${interfaceType}`);
    }
  });
  
  return errors;
};

module.exports = {
  interfacesConfig,
  getAvailableInterfaces,
  getInterfaceGlobalConfig,
  validateInterfaceConfig
};