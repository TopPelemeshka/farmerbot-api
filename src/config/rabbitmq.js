// src/config/rabbitmq.js

const amqp = require('amqplib');
require('dotenv').config();

let channel = null;

const connectRabbitMQ = async () => {
  try {
    const connection = await amqp.connect(process.env.RABBITMQ_URL);
    channel = await connection.createChannel();
    console.log('Подключение к RabbitMQ успешно установлено.');
  } catch (error) {
    console.error('Невозможно подключиться к RabbitMQ:', error);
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
