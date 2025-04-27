# Инструкция по установке FarmerBot API на Raspberry Pi (или Linux)

## 1. Подготовка системы

### 1.1. Создание выделенного пользователя для безопасности
```bash
# Создание нового пользователя для запуска сервиса
sudo adduser <ИМЯ_ПОЛЬЗОВАТЕЛЯ>
# Пример: sudo adduser farmerbot

# Добавление пользователя в группу sudo (опционально)
sudo usermod -aG sudo <ИМЯ_ПОЛЬЗОВАТЕЛЯ>
# Пример: sudo usermod -aG sudo farmerbot

# Переключение на нового пользователя
su - <ИМЯ_ПОЛЬЗОВАТЕЛЯ>
# Пример: su - farmerbot

# Создание директории для проекта
mkdir -p ~/projects
# Далее все операции будут выполняться от имени нового пользователя
```

### 1.1. Обновление системы
```bash
sudo apt update
sudo apt upgrade -y
```

### 1.2. Настройка прав доступа к устройствам
```bash
# Добавление пользователя в группы для доступа к устройствам
sudo usermod -a -G dialout,video,gpio,i2c,spi $USER

# Создание правил udev для доступа к USB-устройствам без sudo
sudo tee /etc/udev/rules.d/99-usb-serial.rules > /dev/null << EOF
SUBSYSTEM=="usb", ATTRS{idVendor}=="*", ATTRS{idProduct}=="*", MODE="0666"
SUBSYSTEM=="tty", MODE="0666"
EOF

# Перезагрузка правил udev
sudo udevadm control --reload-rules
sudo udevadm trigger
```

### 1.3. Включение аппаратных интерфейсов на Raspberry Pi
```bash
sudo raspi-config
```
В интерфейсе необходимо включить:
- Interface Options → Camera → Yes
- Interface Options → I2C → Yes
- Interface Options → SPI → Yes
- Interface Options → Serial Port → Yes (для последовательного порта)

### 1.4. Проверка активации интерфейсов
```bash
# Проверка камеры 
vcgencmd get_camera
# Должно показать: supported=1 detected=1

# Проверка I2C устройств
sudo i2cdetect -y 1

# Проверка доступа к GPIO (если установлен wiringpi)
gpio readall
```

## 2. Установка необходимого ПО

### 2.1. Установка Node.js
```bash
sudo apt install -y nodejs npm
sudo npm install -g n
sudo n stable

# Проверка версий
node -v
npm -v
```

### 2.2. Установка дополнительных зависимостей
```bash
# Библиотеки для работы с изображениями, видео и устройствами
sudo apt install -y libpng-dev libjpeg-dev libwebp-dev libvips-dev
sudo apt install -y ffmpeg
sudo apt install -y fswebcam streamer v4l-utils

# Для Raspberry Pi GPIO
sudo apt install -y wiringpi
```

### 2.3. Установка PostgreSQL
```bash
sudo apt install postgresql postgresql-contrib

# Проверка статуса службы
sudo systemctl status postgresql

# Если служба не работает, запускаем
sudo systemctl start postgresql

# Настройка автозапуска при перезагрузке
sudo systemctl enable postgresql
```

### 2.4. Создание базы данных
```bash
# Войти в систему как пользователь postgres
sudo -i -u postgres

# Войти в консоль PostgreSQL
psql

# Создать новую базу данных
CREATE DATABASE <ИМЯ_БАЗЫ_ДАННЫХ>;
# Пример: CREATE DATABASE farm_bot;

# Установить пароль для пользователя postgres
ALTER USER postgres WITH PASSWORD '<ВАШ_НАДЕЖНЫЙ_ПАРОЛЬ>';
# Пример: ALTER USER postgres WITH PASSWORD 'StrongP@ssw0rd';

# Выход из консоли PostgreSQL
\q

# Выход из пользователя postgres
exit
```

### 2.5. Установка RabbitMQ
```bash
sudo apt install -y curl gnupg apt-transport-https
curl -fsSL https://packages.erlang-solutions.com/ubuntu/erlang_solutions.asc | sudo apt-key add -
echo "deb https://packages.erlang-solutions.com/debian $(lsb_release -cs) contrib" | sudo tee /etc/apt/sources.list.d/erlang.list
sudo apt update
sudo apt install -y erlang-nox rabbitmq-server

# Проверка статуса RabbitMQ
sudo systemctl status rabbitmq-server

# Если служба не работает, запускаем
sudo systemctl start rabbitmq-server

# Настройка автозапуска при перезагрузке
sudo systemctl enable rabbitmq-server
```

## 3. Установка и настройка FarmerBot API

### 3.1. Клонирование репозитория
```bash
# Перейти в директорию для проектов
cd ~/projects

# Клонировать репозиторий с API сервером
git clone <URL_РЕПОЗИТОРИЯ> farmerbot-api
# Пример: git clone https://intst.ru/farmerbot/farmerbot-api

# Перейти в директорию проекта
cd farmerbot-api
```

### 3.2. Создание директорий для хранения данных
```bash
mkdir -p uploads/photos
mkdir -p logs

# Назначение правильных прав
sudo chown -R $USER:$USER .
```

### 3.3. Настройка окружения
```bash
# Создание или редактирование .env файла
nano .env
```

Содержимое файла .env (замените значения, заключенные в угловые скобки, на ваши данные):
```
PORT=<ПОРТ_API_СЕРВЕРА>

# PostgreSQL
DB_HOST=<ХОСТ_БД>  
DB_PORT=<ПОРТ_БД>
DB_NAME=<ИМЯ_БАЗЫ_ДАННЫХ>
DB_USER=<ПОЛЬЗОВАТЕЛЬ_БД>
DB_PASSWORD=<ПАРОЛЬ_БД>

# RabbitMQ
RABBITMQ_URL=<URL_RABBITMQ>

# API Keys с указанием ролей: key:role  
API_KEYS=<КЛЮЧ1>:<РОЛЬ1>,<КЛЮЧ2>:<РОЛЬ2>,<КЛЮЧ3>:<РОЛЬ3>

# Linux-специфичные пути к устройствам (опционально)
DEFAULT_SERIAL_PORT=<ПУТЬ_К_ПОРТУ>
DEFAULT_ARDUINO_PORT=<ПУТЬ_К_АРДУИНО>
```

Пример заполнения:
```
PORT=3000

# PostgreSQL
DB_HOST=localhost  
DB_PORT=5432
DB_NAME=farm_bot
DB_USER=postgres
DB_PASSWORD=StrongP@ssw0rd

# RabbitMQ
RABBITMQ_URL=amqp://localhost

# API Keys с указанием ролей: key:role  
API_KEYS=api_admin_key:admin,api_read_key:read_only,api_mgmt_key:management

```

### 3.4. Установка зависимостей
```bash
npm install
```

### 3.5. Инициализация базы данных и создание API-ключей
```bash
# Очистка БД (только при первой установке)
npm run clear-db

# Создание API-ключей
npm run create-keys

# Создание тестового изображения для камеры
node scripts/createTestJpeg.js
```

## 4. Запуск и автоматизация

### 4.1. Ручной запуск приложения
```bash
npm start
```

### 4.2. Настройка автоматического запуска через PM2
```bash
# Установка PM2 глобально
sudo npm install -g pm2

# Проверка версии
pm2 --version

# Запуск приложения через PM2
pm2 start npm --name "farmerbot-api" -- start

# Настройка автозапуска после перезагрузки
pm2 startup
# Выполните предложенную команду, которую выведет система

# Сохранение текущей конфигурации PM2
pm2 save
```

### 4.3. Управление приложением через PM2
```bash
# Проверка статуса сервиса
pm2 status

# Просмотр логов приложения
pm2 logs farmerbot-api

# Мониторинг приложения
pm2 monit

# Остановка приложения
pm2 stop farmerbot-api

# Перезапуск приложения
pm2 restart farmerbot-api

# Удаление приложения из PM2
pm2 delete farmerbot-api
```

## 5. Тестирование и проверка работоспособности

### 5.1. Тестирование API
```bash
# Проверка, что сервер работает
curl http://localhost:3000

# Проверка API с ключом
curl -H "x-api-key: cucumber" http://localhost:3000/api/devices
```

### 5.2. Запуск автоматических тестов
```bash
npm test
```

### 5.3. Проверка работы камеры
```bash
# Для USB-камеры
fswebcam -r 1280x720 --no-banner test.jpg

# Для камеры Raspberry Pi
raspistill -o test.jpg -t 2000
```

### 5.4. Перезагрузка системы
```bash
sudo reboot
```

## 6. Настройка резервного копирования БД

### 6.1. Создание директории и скрипта резервного копирования
```bash
# Создание директории для резервных копий
sudo mkdir -p /var/backups/postgresql
sudo chown postgres:postgres /var/backups/postgresql

# Создание скрипта резервного копирования
sudo nano /usr/local/bin/pg_backup.sh
```

Содержимое скрипта (замените значения в угловых скобках на свои):
```bash
#!/bin/bash

# Параметры
BACKUP_DIR="/var/backups/postgresql"
DATE=$(date +"%Y-%m-%d_%H-%M-%S")
DB_NAME="<ИМЯ_БАЗЫ_ДАННЫХ>"
USER="<ПОЛЬЗОВАТЕЛЬ_БД>"
PASSWORD="<ПАРОЛЬ_БД>"

# Экспорт переменной окружения для пароля
export PGPASSWORD=$PASSWORD

# Создание резервной копии
pg_dump -U $USER -F c $DB_NAME > $BACKUP_DIR/${DB_NAME}_backup_$DATE.dump

# Удаление резервных копий старше X дней
find $BACKUP_DIR -type f -name "${DB_NAME}_backup_*.dump" -mtime +<КОЛИЧЕСТВО_ДНЕЙ> -exec rm {} \;
```

Пример:
```bash
#!/bin/bash

# Параметры
BACKUP_DIR="/var/backups/postgresql"
DATE=$(date +"%Y-%m-%d_%H-%M-%S")
DB_NAME="farm_bot"
USER="postgres"
PASSWORD="StrongP@ssw0rd"

# Экспорт переменной окружения для пароля
export PGPASSWORD=$PASSWORD

# Создание резервной копии
pg_dump -U $USER -F c $DB_NAME > $BACKUP_DIR/${DB_NAME}_backup_$DATE.dump

# Удаление резервных копий старше 7 дней
find $BACKUP_DIR -type f -name "${DB_NAME}_backup_*.dump" -mtime +7 -exec rm {} \;
```

### 6.2. Настройка прав и автоматизация резервного копирования
```bash
# Установка прав на выполнение скрипта
sudo chmod +x /usr/local/bin/pg_backup.sh

# Настройка файла .pgpass для хранения пароля
sudo -i -u postgres
nano ~/.pgpass

# Добавить в файл строку в формате:
# hostname:port:database:username:password
# Пример:
localhost:*:<ИМЯ_БАЗЫ_ДАННЫХ>:<ПОЛЬЗОВАТЕЛЬ_БД>:<ПАРОЛЬ_БД>
# Пример: localhost:*:farm_bot:postgres:StrongP@ssw0rd

# Установка правильных прав доступа для файла .pgpass
chmod 600 ~/.pgpass
exit

# Редактирование скрипта для использования .pgpass
sudo nano /usr/local/bin/pg_backup.sh
# Заменить строку: export PGPASSWORD=$PASSWORD
# На: export PGPASSFILE=/var/lib/postgresql/.pgpass

# Настройка автоматического выполнения через cron
sudo crontab -u postgres -e

# Добавить строку для запуска в указанное время (формат: минуты часы * * *)
# Пример для запуска в 2 часа ночи ежедневно:
0 2 * * * /usr/local/bin/pg_backup.sh

# Проверка работы резервного копирования
sudo -u postgres /usr/local/bin/pg_backup.sh
ls -l /var/backups/postgresql
```

## 7. Настройка резервного копирования на USB флэшку

### 7.1. Подготовка флэшки и настройка автоматического монтирования

```bash
# Подключите флэшку к Raspberry Pi и определите её идентификатор
lsblk

# Создайте точку монтирования
sudo mkdir -p /mnt/backup_usb

# Получите UUID флэшки (замените sda1 на соответствующий идентификатор)
sudo blkid /dev/sda1

# Настройте автоматическое монтирование, добавив строку в fstab
sudo nano /etc/fstab

# Добавьте строку (замените UUID на полученный ранее):
UUID=XXXX-XXXX /mnt/backup_usb vfat defaults,auto,users,rw,nofail,umask=000 0 0

# Сохраните файл (Ctrl+O, затем Enter) и выйдите (Ctrl+X)

# Проверьте правильность монтирования
sudo mount -a
df -h /mnt/backup_usb

# Создайте на флэшке директории для резервных копий
mkdir -p /mnt/backup_usb/postgres_backups
mkdir -p /mnt/backup_usb/photos_backups
```

### 7.2. Создание скрипта резервного копирования базы данных на флэшку

```bash
# Создайте скрипт для резервного копирования БД на флэшку
sudo nano /usr/local/bin/pg_backup_to_usb.sh
```

Содержимое скрипта:
```bash
#!/bin/bash

# Параметры
USB_BACKUP_DIR="/mnt/backup_usb/postgres_backups"
LOCAL_BACKUP_DIR="/var/backups/postgresql"
DATE=$(date +"%Y-%m-%d_%H-%M-%S")
DB_NAME="farm_bot"
USER="postgres"
RETENTION_DAYS=30

# Проверка доступности флэшки
if [ ! -d "$USB_BACKUP_DIR" ] || ! mountpoint -q /mnt/backup_usb; then
    echo "USB флэшка не смонтирована или недоступна. Резервное копирование только локально."
    exit 1
fi

# Проверка наличия локальной резервной копии
LATEST_BACKUP=$(find $LOCAL_BACKUP_DIR -type f -name "${DB_NAME}_backup_*.dump" -print0 | xargs -0 ls -t | head -n 1)

if [ -z "$LATEST_BACKUP" ]; then
    echo "Локальная резервная копия не найдена."
    exit 1
fi

# Копирование на флэшку
echo "Копирование $LATEST_BACKUP на флэшку..."
cp "$LATEST_BACKUP" "$USB_BACKUP_DIR/"

# Проверка успешности копирования
if [ $? -eq 0 ]; then
    echo "Резервное копирование БД на флэшку выполнено успешно: $(basename "$LATEST_BACKUP")"
else
    echo "Ошибка при копировании на флэшку."
    exit 1
fi

# Удаление старых резервных копий с флэшки
echo "Удаление резервных копий старше $RETENTION_DAYS дней..."
find "$USB_BACKUP_DIR" -type f -name "${DB_NAME}_backup_*.dump" -mtime +$RETENTION_DAYS -delete

echo "Резервное копирование БД на флэшку завершено."
```

### 7.3. Создание скрипта резервного копирования фотографий на флэшку

```bash
# Создайте скрипт для резервного копирования фотографий
sudo nano /usr/local/bin/photos_backup_to_usb.sh
```

Содержимое скрипта:
```bash
#!/bin/bash

# Параметры
USB_BACKUP_DIR="/mnt/backup_usb/photos_backups"
PHOTOS_DIR="/home/$(whoami)/projects/farmerbot-api/uploads/photos"
DATE=$(date +"%Y-%m-%d")
RETENTION_DAYS=60

# Проверка доступности флэшки
if [ ! -d "$USB_BACKUP_DIR" ] || ! mountpoint -q /mnt/backup_usb; then
    echo "USB флэшка не смонтирована или недоступна. Резервное копирование невозможно."
    exit 1
fi

# Создание директории для резервной копии с текущей датой
BACKUP_DATE_DIR="$USB_BACKUP_DIR/$DATE"
mkdir -p "$BACKUP_DATE_DIR"

# Синхронизация фотографий
echo "Синхронизация фотографий с флэшкой..."
rsync -av --delete "$PHOTOS_DIR/" "$BACKUP_DATE_DIR/"

# Проверка успешности синхронизации
if [ $? -eq 0 ]; then
    echo "Резервное копирование фотографий на флэшку выполнено успешно."
    
    # Создаем файл-маркер для отслеживания последнего успешного backup
    touch "$USB_BACKUP_DIR/last_backup_$DATE"
else
    echo "Ошибка при резервном копировании фотографий."
    exit 1
fi

# Удаление старых резервных копий
if [ $RETENTION_DAYS -gt 0 ]; then
    echo "Удаление резервных копий фотографий старше $RETENTION_DAYS дней..."
    find "$USB_BACKUP_DIR" -type d -name "20??-??-??" -mtime +$RETENTION_DAYS -exec rm -rf {} \;
    find "$USB_BACKUP_DIR" -type f -name "last_backup_*" -mtime +$RETENTION_DAYS -delete
fi

echo "Резервное копирование фотографий на флэшку завершено."
```

### 7.4. Настройка прав и автоматизация резервного копирования

```bash
# Установка прав на выполнение скриптов
sudo chmod +x /usr/local/bin/pg_backup_to_usb.sh
sudo chmod +x /usr/local/bin/photos_backup_to_usb.sh

# Настройка регулярного выполнения через cron
# Откройте планировщик cron для текущего пользователя
crontab -e

# Добавьте строки для запуска в указанное время:
# Пример: Копирование БД на флэшку в 3 часа ночи ежедневно
0 3 * * * /usr/local/bin/pg_backup_to_usb.sh >> /home/$(whoami)/pg_usb_backup.log 2>&1

# Пример: Копирование фотографий на флэшку в 4 часа ночи ежедневно
0 4 * * * /usr/local/bin/photos_backup_to_usb.sh >> /home/$(whoami)/photos_usb_backup.log 2>&1

# Сохраните и закройте файл
```

### 7.5. Тестирование резервного копирования

```bash
# Проверка скрипта резервного копирования БД
sudo /usr/local/bin/pg_backup_to_usb.sh

# Проверка скрипта резервного копирования фотографий
sudo /usr/local/bin/photos_backup_to_usb.sh

# Проверка содержимого флэшки
ls -la /mnt/backup_usb/postgres_backups/
ls -la /mnt/backup_usb/photos_backups/
```

### 7.6. Проверка статуса резервного копирования

```bash
# Создание скрипта проверки статуса резервных копий
sudo nano /usr/local/bin/check_backups.sh
```

Содержимое скрипта:
```bash
#!/bin/bash

USB_MOUNT="/mnt/backup_usb"
DB_BACKUP_DIR="$USB_MOUNT/postgres_backups"
PHOTOS_BACKUP_DIR="$USB_MOUNT/photos_backups"
TODAY=$(date +"%Y-%m-%d")
YESTERDAY=$(date -d "yesterday" +"%Y-%m-%d")

echo "=== Проверка статуса резервного копирования ==="
echo "Дата: $TODAY"

# Проверка монтирования флэшки
if ! mountpoint -q $USB_MOUNT; then
    echo "❌ ОШИБКА: USB флэшка не смонтирована"
    exit 1
fi

echo "✅ USB флэшка смонтирована: $(df -h $USB_MOUNT | grep $USB_MOUNT)"

# Проверка последнего резервного копирования БД
echo -e "\n--- Резервное копирование базы данных ---"
LATEST_DB_BACKUP=$(find $DB_BACKUP_DIR -type f -name "farm_bot_backup_*.dump" -print0 | xargs -0 ls -t 2>/dev/null | head -n 1)

if [ -z "$LATEST_DB_BACKUP" ]; then
    echo "❌ ОШИБКА: Резервная копия БД не найдена"
else
    BACKUP_DATE=$(stat -c %y "$LATEST_DB_BACKUP" | cut -d' ' -f1)
    BACKUP_SIZE=$(du -h "$LATEST_DB_BACKUP" | cut -f1)
    echo "✅ Последняя резервная копия БД: $(basename "$LATEST_DB_BACKUP")"
    echo "   Дата: $BACKUP_DATE"
    echo "   Размер: $BACKUP_SIZE"
    
    # Проверка актуальности
    if [[ "$BACKUP_DATE" != "$TODAY" && "$BACKUP_DATE" != "$YESTERDAY" ]]; then
        echo "⚠️ ПРЕДУПРЕЖДЕНИЕ: Резервная копия БД устарела (более 1 дня)"
    fi
fi

# Проверка последнего резервного копирования фотографий
echo -e "\n--- Резервное копирование фотографий ---"
if [ -d "$PHOTOS_BACKUP_DIR/$TODAY" ]; then
    PHOTOS_COUNT=$(find "$PHOTOS_BACKUP_DIR/$TODAY" -type f -name "*.jpg" | wc -l)
    BACKUP_SIZE=$(du -sh "$PHOTOS_BACKUP_DIR/$TODAY" | cut -f1)
    echo "✅ Сегодняшнее резервное копирование фотографий присутствует"
    echo "   Количество фотографий: $PHOTOS_COUNT"
    echo "   Размер: $BACKUP_SIZE"
elif [ -d "$PHOTOS_BACKUP_DIR/$YESTERDAY" ]; then
    PHOTOS_COUNT=$(find "$PHOTOS_BACKUP_DIR/$YESTERDAY" -type f -name "*.jpg" | wc -l)
    BACKUP_SIZE=$(du -sh "$PHOTOS_BACKUP_DIR/$YESTERDAY" | cut -f1)
    echo "✅ Вчерашнее резервное копирование фотографий присутствует"
    echo "   Количество фотографий: $PHOTOS_COUNT"
    echo "   Размер: $BACKUP_SIZE"
else
    echo "❌ ОШИБКА: Актуальная резервная копия фотографий не найдена"
fi

# Проверка свободного места на флэшке
echo -e "\n--- Информация о флэшке ---"
SPACE_INFO=$(df -h $USB_MOUNT | grep $USB_MOUNT)
AVAILABLE=$(echo $SPACE_INFO | awk '{print $4}')
USED_PERCENT=$(echo $SPACE_INFO | awk '{print $5}')

echo "Свободно: $AVAILABLE"
echo "Использовано: $USED_PERCENT"

if [[ $USED_PERCENT == *"9"* ]]; then
    echo "⚠️ ПРЕДУПРЕЖДЕНИЕ: На флэшке заканчивается свободное место"
fi

echo -e "\n=== Проверка завершена ==="
```

```bash
# Установка прав на выполнение
sudo chmod +x /usr/local/bin/check_backups.sh

# Проверка статуса резервного копирования
/usr/local/bin/check_backups.sh
```

## 8. Дополнительные советы по резервному копированию

### 8.1. Обеспечение безопасности данных

* Периодически проверяйте целостность резервных копий
* Храните резервные копии на нескольких носителях
* Рассмотрите возможность шифрования резервных копий с помощью команды:
  ```bash
  gpg -c --cipher-algo AES256 filename.dump
  ```

### 8.2. Автоматическая проверка и оповещение

Для получения оповещений о проблемах с резервным копированием, добавьте в crontab:

```bash
# Ежедневная проверка статуса резервных копий в 9:00 утра
0 9 * * * /usr/local/bin/check_backups.sh | mail -s "Статус резервного копирования FarmerBot" your@email.com
```

### 8.3. Восстановление из резервной копии

#### Восстановление базы данных:

```bash
# Остановите сервер FarmerBot API
pm2 stop farmerbot-api

# Восстановление из выбранной резервной копии
sudo -i -u postgres
pg_restore -c -d farm_bot /mnt/backup_usb/postgres_backups/farm_bot_backup_YYYY-MM-DD_HH-MM-SS.dump

# Перезапустите сервер
pm2 start farmerbot-api
```

#### Восстановление фотографий:

```bash
# Выберите дату резервной копии, например, YYYY-MM-DD
BACKUP_DATE="YYYY-MM-DD"

# Скопируйте фотографии с флэшки
rsync -av /mnt/backup_usb/photos_backups/$BACKUP_DATE/ ~/projects/farmerbot-api/uploads/photos/
```


## 9. Устранение типичных проблем

### 9.1. Проблемы с доступом к USB-устройствам
```bash
# Проверка списка USB-устройств
lsusb

# Проверка последовательных портов
ls -l /dev/ttyUSB*
ls -l /dev/ttyACM*

# Назначение прав, если необходимо
sudo chmod 666 /dev/ttyUSB0
sudo chmod 666 /dev/ttyACM0
```

### 9.2. Проблемы с камерой
```bash
# Проверка доступных камер
v4l2-ctl --list-devices

# Проверка поддерживаемых форматов для камеры
v4l2-ctl --device=/dev/video0 --list-formats-ext

# Перезагрузка модуля камеры Raspberry Pi
sudo modprobe -r bcm2835-v4l2
sudo modprobe bcm2835-v4l2
```

### 9.3. Проблемы с базой данных
```bash
# Проверка статуса PostgreSQL
sudo systemctl status postgresql

# Перезапуск PostgreSQL
sudo systemctl restart postgresql

# Сброс пароля пользователя postgres
sudo -u postgres psql -c "ALTER USER postgres WITH PASSWORD '12344321';"
```

### 9.4. Проблемы с RabbitMQ
```bash
# Проверка статуса RabbitMQ
sudo systemctl status rabbitmq-server

# Перезапуск RabbitMQ
sudo systemctl restart rabbitmq-server

# Проверка логов
sudo journalctl -u rabbitmq-server
```

### 9.5. Проблемы с сетевым доступом
```bash
# Настройка портов в фаерволе
sudo apt install -y ufw
sudo ufw allow 3000/tcp  # Порт API
sudo ufw enable

# Проверка открытых портов
sudo netstat -tulpn | grep 3000
```

## 10. Дополнительная информация

### 10.1. Важные URL и порты
- Web-интерфейс API: http://localhost:3000
- Документация API Swagger: http://localhost:3000/api-docs
- При доступе с другого компьютера: http://[IP-адрес-raspberry-pi]:3000

### 10.2. Типы ролей API-ключей
- `admin` - администратор (полный доступ)
- `read_only` - только чтение данных
- `management` - управление устройствами (без прав администратора)

### 10.3. Структура директорий
- `/src` - исходный код приложения
- `/uploads/photos` - хранилище фотографий
- `/logs` - журналы работы приложения
- `/test` - автотесты

### 10.4. Полезные команды
```bash
# Проверка свободного места на диске
df -h

# Мониторинг использования ресурсов системы
htop

# Просмотр последних логов сервера (подставьте текущую дату)
tail -f logs/combined-$(date +"%Y-%m-%d").log

# Создание дополнительных API-ключей
nano .env  # Отредактировать API_KEYS в формате ключ:роль,ключ:роль
npm run create-keys

# Проверка состояния и версии Node.js
node -v
npm -v

# Проверка статуса всех сервисов
systemctl status postgresql rabbitmq-server

# Просмотр подключенных USB-устройств
lsusb
```

> ❗ **Важное примечание:** Рекомендуется создавать API-ключи достаточной длины и сложности, например случайные строки длиной минимум 16 символов. Никогда не используйте простые слова как API-ключи в продакшн-окружении!

---

Эта инструкция содержит все необходимые шаги для установки и настройки FarmerBot API на Raspberry Pi или другой системе Linux. В случае возникновения проблем с конкретным оборудованием, может потребоваться дополнительная настройка.