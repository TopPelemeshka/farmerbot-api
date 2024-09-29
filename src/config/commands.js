// src/config/commands.js

const commandsConfig = {
  sensor: {
    commands: ['getData'],
  },
  camera: {
    commands: ['getPhoto'],
  },
  lamp: {
    commands: ['turnOn', 'setPower', 'turnOff'],
  },
  irrigation: {
    commands: ['turnOn', 'setPower', 'turnOff'],
  },
  ventilation: {
    commands: ['turnOn', 'setPower', 'turnOff'],
  },
  manipulator: {
    commands: [], // Пока не трогаем
  },
};

module.exports = commandsConfig;
