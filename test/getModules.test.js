// test/getModules.test.js

const axios = require('axios');
const chai = require('chai');
const expect = chai.expect;

const API_URL = 'http://localhost:3000/api';
const ADMIN_KEY = 'cucumber';
const READ_ONLY_KEY = 'pumpkin';
const MANAGEMENT_KEY = 'sunflower';

function getHeaders(apiKey) {
  return {
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  };
}

describe('GET /devices/modules', () => {
  it('should return modules for admin', async () => {
    const res = await axios.get(`${API_URL}/devices/modules`, getHeaders(ADMIN_KEY));
    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('object');

    // Проверим, что есть типы устройств
    expect(res.data).to.have.property('sensor').that.is.an('array');
    expect(res.data).to.have.property('lamp').that.is.an('array');
    // и т.д.
  });

  it('should return modules for read_only', async () => {
    const res = await axios.get(`${API_URL}/devices/modules`, getHeaders(READ_ONLY_KEY));
    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('object');
  });

  it('should return modules for management', async () => {
    const res = await axios.get(`${API_URL}/devices/modules`, getHeaders(MANAGEMENT_KEY));
    expect(res.status).to.equal(200);
    expect(res.data).to.be.an('object');
  });
});
