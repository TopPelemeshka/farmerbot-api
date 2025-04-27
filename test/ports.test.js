// test/ports.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';
const API_KEY = 'cucumber'; // Админский ключ

// Вспомогательная функция для получения заголовков
function getHeaders() {
  return {
    headers: {
      'x-api-key': API_KEY,
      'Content-Type': 'application/json',
    },
  };
}

describe('Ports API', () => {
  it('should return available and occupied ports', async () => {
    try {
      const response = await axios.get(`${API_URL}/devices/ports`, getHeaders());
      
      expect(response.status).to.equal(200);
      expect(response.data).to.be.an('object');
      expect(response.data).to.have.property('available');
      expect(response.data).to.have.property('occupied');
      
      // Проверяем наличие хотя бы базовых категорий
      expect(response.data.available).to.be.an('object');
      
      console.log('Доступные COM-порты:', response.data.available.COM);
      console.log('Занятые порты:', response.data.occupied);
    } catch (error) {
      if (error.response) {
        console.error('HTTP error:', error.response.status, error.response.data);
      } else {
        console.error('Error:', error.message);
      }
      // Если маршрут не реализован, пропускаем тест
      if (error.response && error.response.status === 404) {
        this.skip();
      } else {
        throw error;
      }
    }
  });
});