// src/modules/irrigation/moduleA.js

const turnOn = async (device) => {
  // Логика включения полива
  console.log(`[МОДУЛЬ] Полив ${device.id} включен на порту ${device.port}.`);
};

const turnOff = async (device) => {
  // Логика выключения полива
  console.log(`[МОДУЛЬ] Полив ${device.id} выключен на порту ${device.port}.`);
};

const waterVolume = async (device, volume) => {
  const performance = device.performance; // л/час
  if (!performance || performance <= 0) {
    throw new Error(`Неверная производительность для устройства ${device.id}.`);
  }

  // Расчёт времени работы для подачи заданного объёма воды
  const timeInHours = volume / 1000 / performance; // Конвертируем мл в литры
  const timeInMilliseconds = timeInHours * 60 * 60 * 1000;

  await turnOn(device);

  console.log(`[МОДУЛЬ] Полив ${device.id} будет работать ${timeInMilliseconds} мс для подачи ${volume} мл воды.`);

  // Планируем отключение устройства после заданного времени
  setTimeout(async () => {
    await turnOff(device);
    console.log(`[МОДУЛЬ] Полив ${device.id} завершён.`);
  }, timeInMilliseconds);
};

module.exports = {
  turnOn,
  turnOff,
  waterVolume,
};
