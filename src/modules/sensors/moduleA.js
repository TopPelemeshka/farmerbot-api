// src/modules/sensors/moduleA.js

// Пример модуля для сенсора типа moduleA

const getData = async (device) => {
  // Логика получения данных с сенсора moduleA
  console.log(`[МОДУЛЬ] Датчик ${device.id} снял показатели на порту ${device.port}.`);
  // Возвращаем объект с измеренными параметрами
  return {
    temperature: 22.5, // Температура в градусах Цельсия
    humidity: 55,      // Влажность в процентах
    co2: 400,          // Концентрация CO₂ в ppm
    // Добавьте другие параметры, если сенсор их измеряет
  };
};

module.exports = {
  getData,
};
