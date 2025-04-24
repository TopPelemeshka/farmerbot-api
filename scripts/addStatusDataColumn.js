// scripts/addStatusDataColumn.js

const { sequelize } = require('../src/config/db');
const logger = require('../src/utils/logger');
require('../src/models'); // Импортируем все модели через index.js
require('dotenv').config();

const addStatusDataColumn = async () => {
  try {
    // Подключение к базе данных
    await sequelize.authenticate();
    logger.info('Подключение к базе данных успешно.');

    // Проверяем существование таблицы OperationHistories
    const tableExists = await sequelize.query(
      "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = 'OperationHistories')",
      { type: sequelize.QueryTypes.SELECT }
    );
    
    if (!tableExists[0].exists) {
      logger.error('Таблица OperationHistories не существует.');
      process.exit(1);
    }

    // Проверяем наличие столбца status_data
    const columnsQuery = await sequelize.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'OperationHistories' AND column_name = 'status_data'",
      { type: sequelize.QueryTypes.SELECT }
    );
    
    if (columnsQuery.length > 0) {
      logger.info('Столбец status_data уже существует.');
      process.exit(0);
    }

    // Добавляем столбец status_data
    await sequelize.query(
      "ALTER TABLE \"OperationHistories\" ADD COLUMN status_data JSONB DEFAULT NULL"
    );
    logger.info('Добавлен столбец status_data в таблицу OperationHistories.');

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

addStatusDataColumn();