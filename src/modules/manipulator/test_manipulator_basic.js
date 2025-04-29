// src/modules/manipulator/test_manipulator_basic.js
const logger = require('../../utils/logger');

// --- Обработчики команд ---

const getStatusHandler = async (device, parameters, interfaceInfo) => {
    logger.info(`[MANIPULATOR_TEST_BASIC] Запрос статуса для манипулятора ${device.id}.`);
    // Имитация статуса
    const position = {
        x: parseFloat((Math.random() * 100).toFixed(2)),
        y: parseFloat((Math.random() * 100).toFixed(2)),
        z: parseFloat((Math.random() * 50).toFixed(2))
    };
    const isBusy = Math.random() > 0.7;
    return {
        is_busy: isBusy,
        current_position: position,
        status: isBusy ? 'Moving' : 'Idle',
        interface_type: interfaceInfo.type,
    };
};

// Пример кастомной команды
const moveToPositionHandler = async (device, parameters, interfaceInfo) => {
    const x = parameters?.x;
    const y = parameters?.y;
    const z = parameters?.z;

    if (x === undefined || y === undefined || z === undefined) {
        throw new Error('Необходимо указать координаты x, y, z в параметрах.');
    }

    logger.info(`[MANIPULATOR_TEST_BASIC] Манипулятор ${device.id} начинает движение к (${x}, ${y}, ${z}) через интерфейс ${interfaceInfo.type}.`);
    // Имитация движения
    await new Promise(resolve => setTimeout(resolve, 3000)); // Движение 3 секунды
    logger.info(`[MANIPULATOR_TEST_BASIC] Манипулятор ${device.id} достиг позиции (${x}, ${y}, ${z}).`);

    return { success: true, message: `Движение к (${x}, ${y}, ${z}) завершено`, final_position: { x, y, z } };
};


// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Базовый тестовый модуль для манипулятора. Имитирует получение статуса и выполнение команды перемещения.",

  commands: {
    getStatus: {
      description: "Получает смоделированный статус манипулятора (занят ли, текущая позиция).",
      parameters: [],
      handler: getStatusHandler
    },
    // Пример добавления кастомной команды
    moveToPosition: {
        description: "Имитирует перемещение манипулятора в заданные координаты.",
        parameters: [
            { name: "x", type: "number", description: "Координата X", required: true },
            { name: "y", type: "number", description: "Координата Y", required: true },
            { name: "z", type: "number", description: "Координата Z", required: true }
        ],
        handler: moveToPositionHandler
    }
    // Другие команды: grab, release, home и т.д.
  }
};