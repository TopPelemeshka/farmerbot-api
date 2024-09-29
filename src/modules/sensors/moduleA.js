// src/modules/sensors/moduleA.js

// Пример модуля для сенсора типа moduleA
const getData = async (device) => {
  // Логика получения данных с сенсора moduleA
  // Например, взаимодействие с аппаратным обеспечением или API
  // Возвращаемые данные могут быть любыми, например:
  return {
    temperature: 22.5,
    humidity: 55,
  };
};

module.exports = {
  getData,
};
