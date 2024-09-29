// src/modules/ventilation/moduleA.js

// Пример модуля для вентиляции типа moduleA
const turnOn = async (device) => {
  // Логика включения вентиляции
  console.log(`Вентиляция ${device.id} включена.`);
};

const setPower = async (device, power) => {
  // Логика настройки мощности вентиляции
  console.log(`Вентиляция ${device.id} настроена на мощность ${power}%.`);
};

const turnOff = async (device) => {
  // Логика выключения вентиляции
  console.log(`Вентиляция ${device.id} выключена.`);
};

module.exports = {
  turnOn,
  setPower,
  turnOff,
};
