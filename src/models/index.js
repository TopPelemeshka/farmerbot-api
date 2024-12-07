// src/models/index.js

const Device = require('./device');
const Command = require('./command');
const Schedule = require('./schedule');
const OperationHistory = require('./operationHistory');
const SensorData = require('./sensorData');
const RequestLog = require('./requestLog');
const ApiKey = require('./apiKey');

// Определение ассоциаций
Device.hasMany(Command, { foreignKey: 'device_id', as: 'commands' });
Command.belongsTo(Device, { foreignKey: 'device_id', as: 'device' });

Device.hasMany(Schedule, { foreignKey: 'device_id', as: 'schedules' });
Schedule.belongsTo(Device, { foreignKey: 'device_id', as: 'device' });

Device.hasMany(OperationHistory, { foreignKey: 'device_id', as: 'operationHistories' });
OperationHistory.belongsTo(Device, { foreignKey: 'device_id', as: 'device' });

Device.hasMany(SensorData, { foreignKey: 'device_id', as: 'sensorData' });
SensorData.belongsTo(Device, { foreignKey: 'device_id', as: 'device' });

module.exports = { Device, Command, Schedule, OperationHistory, SensorData, RequestLog, ApiKey };
