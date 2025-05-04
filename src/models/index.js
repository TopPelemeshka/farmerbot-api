// src/models/index.js

const Device = require('./device');
const Command = require('./command');
const Schedule = require('./schedule');
const OperationHistory = require('./operationHistory');
const SensorData = require('./sensorData');
const RequestLog = require('./requestLog');
const ApiKey = require('./apiKey');
const Photo = require('./photo');
const Scenario = require('./scenario');
const Notification = require('./notification');
const User = require('./user');

// Определение ассоциаций
Device.hasMany(Command, { foreignKey: 'device_id', as: 'commands' });
Command.belongsTo(Device, { foreignKey: 'device_id', as: 'device' });

Device.hasMany(Schedule, { foreignKey: 'device_id', as: 'schedules' });
Schedule.belongsTo(Device, { foreignKey: 'device_id', as: 'device' });

Device.hasMany(OperationHistory, { foreignKey: 'device_id', as: 'operationHistories' });
OperationHistory.belongsTo(Device, { foreignKey: 'device_id', as: 'device' });

Device.hasMany(SensorData, { foreignKey: 'device_id', as: 'sensorData' });
SensorData.belongsTo(Device, { foreignKey: 'device_id', as: 'device' });

// Добавляем связи для фотографий
Device.hasMany(Photo, { foreignKey: 'device_id', as: 'photos' });
Photo.belongsTo(Device, { foreignKey: 'device_id', as: 'device' });

// Условная связь с Command по command_id
Photo.belongsTo(Command, { foreignKey: 'command_id', targetKey: 'command_id', as: 'command' });

// Добавляем ассоциации для Scenario (пока не нужны, но можно добавить позже при необходимости)
// Например, если нужно связать сценарий с устройствами, которые он использует.

module.exports = { Device, Command, Schedule, OperationHistory, SensorData, RequestLog, ApiKey, Photo, Scenario, Notification, User,};