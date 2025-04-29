// scripts/initInterfaceConfigs.js

const fs = require('fs');
const path = require('path');
const interfacesConfig = require('../src/config/interfaces').interfacesConfig;

/**
 * Скрипт для инициализации директории с JSON-конфигурациями интерфейсов
 */
async function initInterfaceConfigs() {
  try {
    // Путь к директории с конфигурациями
    const configDir = path.join(process.cwd(), 'configs', 'interfaces');
    
    // Проверяем существование директории
    if (!fs.existsSync(configDir)) {
      console.log(`Создание директории для конфигураций интерфейсов: ${configDir}`);
      fs.mkdirSync(configDir, { recursive: true });
    } else {
      console.log(`Директория для конфигураций уже существует: ${configDir}`);
    }
    
    // Конвертируем текущие настройки в JSON-файлы
    for (const [interfaceType, config] of Object.entries(interfacesConfig)) {
      const configPath = path.join(configDir, `${interfaceType}.json`);
      
      // Проверяем, существует ли уже файл конфигурации
      if (fs.existsSync(configPath)) {
        console.log(`Файл конфигурации для интерфейса ${interfaceType} уже существует: ${configPath}`);
        continue;
      }
      
      // Добавляем секцию комментариев для удобства
      const configWithComments = {
        ...config,
        comments: {
          general: `Файл конфигурации для интерфейса ${interfaceType}.`,
          timestamp: new Date().toISOString(),
          auto_generated: true
        }
      };
      
      // Сохраняем конфигурацию в файл
      fs.writeFileSync(configPath, JSON.stringify(configWithComments, null, 2));
      console.log(`Создан файл конфигурации для интерфейса ${interfaceType}: ${configPath}`);
    }
    
    console.log('Инициализация конфигураций интерфейсов завершена успешно.');
  } catch (error) {
    console.error(`Ошибка при инициализации конфигураций интерфейсов: ${error.message}`);
    process.exit(1);
  }
}

// Запускаем процесс инициализации
initInterfaceConfigs();