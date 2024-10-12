// src/config/rabbitmq.js

const amqp = require('amqplib');
const logger = require('../utils/logger'); // Импортируем логгер
require('dotenv').config();

let channel = null;

const connectRabbitMQ = async () => {
  try {
    const connection = await amqp.connect(process.env.RABBITMQ_URL);
    channel = await connection.createChannel();
    logger.info('Подключение к RabbitMQ успешно установлено.');
  } catch (error) {
    logger.error(`Невозможно подключиться к RabbitMQ: ${error.message}`);
    process.exit(1);
  }
};

const getChannel = () => {
  if (!channel) {
    throw new Error('Канал RabbitMQ не инициализирован.');
  }
  return channel;
};

module.exports = { connectRabbitMQ, getChannel };
