// src/modules/lamps/moduleA.js

// Пример модуля для лампы типа moduleA
const turnOn = async (device) => {
  // Логика включения лампы
  console.log(`Лампа ${device.id} включена.`);
};

const setPower = async (device, power) => {
  // Логика настройки мощности лампы
  console.log(`Лампа ${device.id} настроена на мощность ${power}%.`);
};

const turnOff = async (device) => {
  // Логика выключения лампы
  console.log(`Лампа ${device.id} выключена.`);
};

module.exports = {
  turnOn,
  setPower,
  turnOff,
};
