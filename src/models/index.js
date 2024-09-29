// src/models/index.js

const Device = require('./device');
const Command = require('./command');

// Определение ассоциаций
Device.hasMany(Command, { foreignKey: 'device_id', as: 'commands' });
Command.belongsTo(Device, { foreignKey: 'device_id', as: 'device' });

module.exports = { Device, Command };
