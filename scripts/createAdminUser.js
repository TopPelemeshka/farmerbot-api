// scripts/createAdminUser.js
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') }); // Указываем путь к .env
const { sequelize } = require('../src/config/db');
const User = require('../src/models/user'); // Импортируем модель
const logger = require('../src/utils/logger');
require('../src/models'); // Убедимся, что все модели загружены

const createAdmin = async () => {
  // Получаем данные из переменных окружения или используем значения по умолчанию
  const adminUsername = process.env.ADMIN_USER_USERNAME || 'admin';
  const adminPassword = process.env.ADMIN_USER_PASSWORD || 'password'; // !! ВАЖНО: Замените на надежный пароль или передавайте через ENV !!
  const adminRole = process.env.ADMIN_USER_ROLE || 'admin';

  if (!adminPassword || adminPassword === 'password') {
     console.warn('\x1b[33m%s\x1b[0m', 'ВНИМАНИЕ: Используется пароль администратора по умолчанию ("password") или он не задан через ADMIN_USER_PASSWORD. Настоятельно рекомендуется установить надежный пароль через переменную окружения.');
  }

  try {
    // Синхронизируем модель User, если таблица еще не создана
    await sequelize.sync();
    logger.info('[createAdminUser] Соединение с БД и синхронизация модели User выполнены.');

    // Ищем или создаем пользователя
    const [user, created] = await User.findOrCreate({
      where: { username: adminUsername },
      defaults: {
        passwordHash: adminPassword, // Пароль будет захеширован хуком beforeCreate
        role: adminRole,
        is_active: true,
      },
    });

    if (created) {
      logger.info(`[createAdminUser] Администратор "${adminUsername}" с ролью "${adminRole}" успешно создан.`);
      console.log(`Администратор "${adminUsername}" успешно создан.`);
    } else {
      logger.warn(`[createAdminUser] Администратор "${adminUsername}" уже существует.`);
      console.log(`Администратор "${adminUsername}" уже существует.`);
      // Опционально: можно обновить роль существующего админа, если это необходимо
      // if (user.role !== adminRole) {
      //   await user.update({ role: adminRole });
      //   logger.info(`[createAdminUser] Роль администратора "${adminUsername}" обновлена на "${adminRole}".`);
      //   console.log(`Роль администратора "${adminUsername}" обновлена на "${adminRole}".`);
      // }
    }
    process.exit(0);
  } catch (error) {
    logger.error(`[createAdminUser] Ошибка при создании администратора: ${error.message}`, error.stack);
    console.error('Ошибка при создании администратора:', error.message);
    process.exit(1);
  }
};

createAdmin();