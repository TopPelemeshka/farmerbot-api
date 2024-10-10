// src/modules/lamps/moduleA.js

// Пример модуля для лампы типа moduleA

const turnOn = async (device, power = 100) => {
  // Логика включения лампы с мощностью power
  console.log(`Лампа ${device.id} включена с мощностью ${power}% на порту ${device.port}.`);
};

const turnOff = async (device) => {
  // Логика выключения лампы
  console.log(`Лампа ${device.id} выключена на порту ${device.port}.`);
};

module.exports = {
  turnOn,
  turnOff,
};
