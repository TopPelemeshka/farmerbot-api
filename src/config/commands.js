// src/config/commands.js

const commandsConfig = {
  sensor: {
    commands: ['getData', 'getStatus'],
  },
  camera: {
    commands: ['getPhoto', 'getStatus'],
  },
  lamp: {
    commands: ['turnOn', 'turnOff', 'getStatus'],
  },
  irrigation: {
    commands: ['turnOn', 'turnOff', 'waterVolume', 'getStatus'],
  },
  ventilation: {
    commands: ['turnOn', 'turnOff', 'getStatus'],
  },
  manipulator: {
    commands: ['getStatus'], // Пока не трогаем
  },
};

module.exports = commandsConfig;
