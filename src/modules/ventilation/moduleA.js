// src/modules/ventilation/moduleA.js

// Пример модуля для вентиляции типа moduleA

const turnOn = async (device, power = 100) => {
  // Логика включения вентиляции
  console.log(`Вентиляция ${device.id} включена с мощностью ${power}% на порту ${device.port}.`);
};

const turnOff = async (device) => {
  // Логика выключения вентиляции
  console.log(`Вентиляция ${device.id} выключена на порту ${device.port}.`);
};

module.exports = {
  turnOn,
  turnOff,
};
