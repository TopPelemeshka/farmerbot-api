// src/consumers/commandConsumer.js

const { getChannel } = require('../config/rabbitmq');
const Device = require('../models/device');
const Command = require('../models/command');

const QUEUE_NAME = 'commands_queue';

const startCommandConsumer = async () => {
  try {
    const channel = getChannel();
    await channel.assertQueue(QUEUE_NAME, { durable: true });
    channel.prefetch(1); // Обработка одного сообщения за раз

    console.log(`Ожидание сообщений в очереди: ${QUEUE_NAME}`);

    channel.consume(QUEUE_NAME, async (msg) => {
      if (msg !== null) {
        const command = JSON.parse(msg.content.toString());
        console.log('Получена команда:', command);

        try {
          // Пример выполнения команды
          // Здесь вы можете добавить логику взаимодействия с устройством
          // Например, отправить сигнал на устройство через GPIO, HTTP-запросы и т.д.

          // Имитируем выполнение команды с задержкой
          await new Promise(resolve => setTimeout(resolve, 2000)); // 2 секунды

          // Обновление статуса команды в базе данных
          await Command.update(
            { status: 'executed', executed_at: new Date() },
            { where: { command_id: command.command_id } }
          );

          channel.ack(msg);
          console.log('Команда выполнена и подтверждена.');
        } catch (error) {
          console.error('Ошибка при выполнении команды:', error);
          // Обновление статуса команды как неудачной
          await Command.update(
            { status: 'failed' },
            { where: { command_id: command.command_id } }
          );
          channel.nack(msg, false, false); // Отклоняем сообщение без повторной отправки
        }
      }
    });
  } catch (error) {
    console.error('Ошибка потребителя команд:', error);
  }
};

module.exports = { startCommandConsumer };
