// src/modules/sensors/moduleB.js

const getData = async (device) => {
  // Логика получения данных с сенсора moduleB
  console.log(`[МОДУЛЬ] Датчик ${device.id} снял показатели на порту ${device.port}.`);
  // Этот сенсор может измерять pH почвы и влажность почвы

  return {
    soil_ph: 6.8,           // pH почвы
    soil_moisture: 45,      // Влажность почвы в процентах
  };
};

module.exports = {
  getData,
};
