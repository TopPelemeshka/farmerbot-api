// src/modules/lamps/moduleA.js

// Пример модуля для полива типа moduleA
const turnOn = async (device) => {
  // Логика включения полива
  console.log(`Полив ${device.id} включен.`);
};

const setPower = async (device, power) => {
  // Логика настройки мощности полива
  console.log(`Полив ${device.id} настроен на мощность ${power}%.`);
};

const turnOff = async (device) => {
  // Логика выключения полива
  console.log(`Полив ${device.id} выключен.`);
};

module.exports = {
  turnOn,
  setPower,
  turnOff,
};
