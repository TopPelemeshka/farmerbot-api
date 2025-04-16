// scripts/migrateInterfaces.js

const { sequelize } = require('../src/config/db');
const logger = require('../src/utils/logger');
require('../src/models'); // Импортируем все модели через index.js
require('dotenv').config();

const migrateInterfaces = async () => {
  try {
    // Подключение к базе данных
    await sequelize.authenticate();
    logger.info('Подключение к базе данных успешно.');

    // Переносим данные из колонки port в новую структуру
    logger.info('Начинаем миграцию существующих устройств...');

    // Проверяем существование таблицы devices
    const tableExists = await sequelize.query(
      "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'devices')",
      { type: sequelize.QueryTypes.SELECT }
    );
    
    if (!tableExists[0].exists) {
      logger.info('Таблица devices не существует, создаем новую схему.');
      await sequelize.sync({ alter: true });
      process.exit(0);
    }

    // Проверяем наличие необходимых столбцов
    const columnsQuery = await sequelize.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'devices'",
      { type: sequelize.QueryTypes.SELECT }
    );
    
    const columns = columnsQuery.map(col => col.column_name);
    const hasInterfaceTypeColumn = columns.includes('interface_type');
    const hasInterfaceConfigColumn = columns.includes('interface_config');
    
    // Если столбцы уже существуют, то просто обновляем схему
    if (hasInterfaceTypeColumn && hasInterfaceConfigColumn) {
      logger.info('Столбцы interface_type и interface_config уже существуют.');
      await sequelize.sync({ alter: true });
      process.exit(0);
    }

    // Добавляем столбцы interface_type и interface_config
    if (!hasInterfaceTypeColumn) {
      await sequelize.query(
        "ALTER TABLE devices ADD COLUMN interface_type VARCHAR(20) DEFAULT 'USB'"
      );
      logger.info('Добавлен столбец interface_type.');
    }

    if (!hasInterfaceConfigColumn) {
      await sequelize.query(
        "ALTER TABLE devices ADD COLUMN interface_config JSONB DEFAULT '{}'"
      );
      logger.info('Добавлен столбец interface_config.');
    }

    // Получаем все существующие устройства
    const devices = await sequelize.query(
      "SELECT id, port FROM devices",
      { type: sequelize.QueryTypes.SELECT }
    );

    // Обновляем каждое устройство с учетом существующего порта
    for (const device of devices) {
      const port = device.port;
      let interfaceType = 'USB'; // По умолчанию
      let interfaceConfig = {};

      // Если порт указан, определяем тип интерфейса по умолчанию
      if (port !== null && port !== undefined) {
        // Определяем интерфейс по порту (упрощенная логика)
        if (port >= 0 && port <= 65535) {
          // Используем COM для более низких портов
          if (port < 100) {
            interfaceType = 'COM';
            interfaceConfig = {
              com_port: `COM${port}`,
              baud_rate: 9600
            };
          } 
          // Если больше 100, предполагаем, что это GPIO
          else {
            interfaceType = 'GPIO';
            interfaceConfig = {
              pin_mode: 'output'
            };
          }
        }
      }

      // Обновляем устройство
      await sequelize.query(
        `UPDATE devices SET interface_type = ?, interface_config = ? WHERE id = ?`,
        {
          replacements: [interfaceType, JSON.stringify(interfaceConfig), device.id]
        }
      );
      
      logger.info(`Устройство ID=${device.id} обновлено: интерфейс=${interfaceType}, конфигурация=${JSON.stringify(interfaceConfig)}`);
    }

    // Применяем обновленную схему
    await sequelize.sync({ alter: true });
    
    logger.info('Миграция завершена успешно.');
    console.log('Миграция завершена успешно.');
    process.exit(0);
  } catch (error) {
    logger.error(`Ошибка при миграции: ${error.message}`);
    console.error('Ошибка при миграции:', error);
    process.exit(1);
  }
};

migrateInterfaces();