// src/config/commands.js

const commandsConfig = {
  sensor: {
    commands: ['getData'],
  },
  camera: {
    commands: ['getPhoto'],
  },
  lamp: {
    commands: ['turnOn', 'turnOff'],
  },
  irrigation: {
    commands: ['turnOn', 'turnOff', 'waterVolume'],
  },
  ventilation: {
    commands: ['turnOn', 'turnOff'],
  },
  manipulator: {
    commands: [], // Пока не трогаем
  },
};

module.exports = commandsConfig;
