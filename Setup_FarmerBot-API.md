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

### 1.2. Обновление системы
```bash
sudo apt update
sudo apt upgrade -y
```

### 1.3. Настройка прав доступа к устройствам
```bash
# Добавление пользователя в группы для доступа к устройствам
# (необходимо для работы с COM-портами, камерами, GPIO, I2C, SPI и т.д.)
sudo usermod -a -G dialout,video,gpio,i2c,spi $USER

# Создание правил udev для доступа к USB-устройствам без sudo (опционально, но рекомендуется)
# Это правило предоставляет широкие права, уточните idVendor/idProduct для большей безопасности, если нужно.
sudo tee /etc/udev/rules.d/99-usb-serial.rules > /dev/null << EOF
SUBSYSTEM=="usb", ATTRS{idVendor}=="*", ATTRS{idProduct}=="*", MODE="0666"
SUBSYSTEM=="tty", MODE="0666"
EOF

# Перезагрузка правил udev
sudo udevadm control --reload-rules
sudo udevadm trigger
```
*Примечание: После добавления пользователя в группы может потребоваться перезагрузка (`sudo reboot`) или повторный вход в систему, чтобы изменения вступили в силу.*

### 1.4. Включение аппаратных интерфейсов на Raspberry Pi
```bash
sudo raspi-config
```
В интерфейсе `raspi-config` необходимо включить нужные интерфейсы через меню `Interface Options` (или аналогичное в вашей версии):
- `Camera`: Включить поддержку CSI камеры (пункт может отсутствовать, тогда включать не требуется).
- `I2C`: Включить интерфейс I2C.
- `SPI`: Включить интерфейс SPI.
- `Serial Port`: Включить аппаратный последовательный порт. Отключите `login shell over serial`, если не планируете использовать его для консоли.

### 1.5. Проверка активации интерфейсов (опционально)
```bash
# Проверка камеры (может отличаться в зависимости от версии RPi OS)
# vcgencmd get_camera # Для старых версий
libcamera-hello --list-cameras # Для новых версий с libcamera

# Проверка I2C устройств
sudo i2cdetect -y 1
```

## 2. Установка необходимого ПО

### 2.1. Установка Node.js
Рекомендуется использовать LTS-версию Node.js.
```bash
# Установка n (менеджер версий Node.js)
sudo apt install -y npm
sudo npm install -g n

# Установка последней LTS-версии Node.js
sudo n lts

# Обновление npm до последней версии (опционально)
sudo npm install -g npm@latest

# Удаление старых версий, установленных через apt (если были)
sudo apt purge -y nodejs npm

# Проверка версий
node -v
npm -v
```

### 2.2. Установка дополнительных зависимостей
```bash
# Библиотеки для работы с изображениями (sharp), видео (ffmpeg) и устройствами
sudo apt install -y build-essential python3 # python нужен для node-gyp (сборка нативных модулей)
sudo apt install -y libpng-dev libjpeg-dev libwebp-dev libvips-dev # Зависимости для sharp
sudo apt install -y ffmpeg # Для обработки видео/аудио, используется модулем usbWebcam
sudo apt install -y fswebcam v4l-utils # Утилиты для работы с USB-камерами (fswebcam может быть запасным вариантом)
# streamer не всегда доступен, можно пропустить, если не используется напрямую модулями
# sudo apt install -y streamer

# Для Raspberry Pi GPIO (wiringpi устарел, модули могут использовать pigpio или onoff)
# sudo apt install -y wiringpi # Установка, если все же требуется старым модулем
# Рекомендуется проверить документацию используемых GPIO модулей на предмет зависимостей
```
*Примечание: Начиная с Raspberry Pi OS Bullseye, `wiringpi` официально не поддерживается. Убедитесь, что ваши модули GPIO используют современные библиотеки (`pigpio`, `onoff` и т.д.).*

### 2.3. Установка PostgreSQL
```bash
sudo apt install -y postgresql postgresql-contrib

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

# Создать новую базу данных (замените <ИМЯ_БАЗЫ_ДАННЫХ> на ваше)
CREATE DATABASE <ИМЯ_БАЗЫ_ДАННЫХ>;
# Пример: CREATE DATABASE farmerbot_db;

# Установить пароль для пользователя postgres (замените <ВАШ_НАДЕЖНЫЙ_ПАРОЛЬ> на ваш)
# ВАЖНО: Запомните этот пароль, он понадобится для .env и для веб-интерфейса БД
ALTER USER postgres WITH PASSWORD '<ВАШ_НАДЕЖНЫЙ_ПАРОЛЬ>';
# Пример: ALTER USER postgres WITH PASSWORD 'StrongP@ssw0rd';

# Выход из консоли PostgreSQL
\q

# Выход из пользователя postgres
exit

# Повторная проверка
# Перезагрузка PostgreSQL
sudo systemctl reload postgresql

# Войдите в консоль psql от имени суперпользователя postgres:
sudo -u postgres psql

# Выполните команду для установки/подтверждения пароля (замените <ВАШ_НАДЕЖНЫЙ_ПАРОЛЬ> на ваш):
ALTER USER postgres WITH PASSWORD '<ВАШ_НАДЕЖНЫЙ_ПАРОЛЬ>';

# Выйдите из psql:
\q

```

### 2.5. Установка RabbitMQ (из стандартных репозиториев)

Этот метод использует Erlang и RabbitMQ из стандартных репозиториев вашей системы (Raspberry Pi OS / Debian). Версии могут быть не самыми последними, но это самый простой способ установки, если внешние репозитории недоступны или не нужны самые свежие версии.

1.  **Подготовка системы:**
    Убедимся, что список пакетов обновлен и установлены базовые утилиты.
    ```bash
    sudo apt update
    sudo apt install -y apt-transport-https # На всякий случай, для работы с https репозиториями (хотя здесь используем стандартные)
    ```

3.  **Установка Erlang:**
    Установим Erlang из стандартных репозиториев вашей системы.
    ```bash
    sudo apt install -y erlang-nox # '-nox' означает версию без графических компонент, идеально для сервера
    ```
    *Если `erlang-nox` не найдется, попробуйте просто `sudo apt install -y erlang`.*

4.  **Установка RabbitMQ Server:**
    Теперь установим сам RabbitMQ сервер, также из стандартных репозиториев. Он должен подтянуть Erlang как зависимость, если вы не установили его на предыдущем шаге, или использовать уже установленный.
    ```bash
    sudo apt install -y rabbitmq-server
    ```

5.  **Управление службой RabbitMQ:**

    *   **Запуск службы** (часто запускается автоматически после установки, но проверим):
        ```bash
        sudo systemctl start rabbitmq-server
        ```
    *   **Включение автозапуска** (чтобы RabbitMQ стартовал при каждой загрузке системы):
        ```bash
        sudo systemctl enable rabbitmq-server
        ```
    *   **Проверка статуса службы:**
        Убедитесь, что служба работает корректно.
        ```bash
        sudo systemctl status rabbitmq-server
        ```
        Вы должны увидеть сообщение `active (running)` или аналогичное. Для выхода из просмотра статуса нажмите `q`.

### 2.6. Установка Веб-интерфейса для PostgreSQL (Adminer) (Опционально)
Adminer - это легковесный веб-интерфейс для управления базами данных, написанный на PHP.
```bash
# Установка веб-сервера Apache и PHP с расширением для PostgreSQL
sudo apt install -y apache2 php libapache2-mod-php php-pgsql

# Переход в корневую директорию веб-сервера
cd /var/www/html

# Удаление стандартной страницы Apache (если есть)
sudo rm index.html

# Скачивание последней версии Adminer
# (Проверьте актуальную ссылку на официальном сайте adminer.org)
sudo wget https://github.com/vrana/adminer/releases/download/v4.8.1/adminer-4.8.1.php

# Переименование для удобства доступа
sudo mv adminer-4.8.1.php adminer.php

# Установка прав доступа (Apache должен иметь возможность читать файл)
sudo chown www-data:www-data adminer.php

# Перезапуск Apache для применения изменений
sudo systemctl restart apache2

# Найдите файл pg_hba.conf
sudo -u postgres psql -c 'SHOW hba_file;'

# Откройте файл для редактирования (например, sudo nano /etc/postgresql/<ВЕРСИЯ>/main/pg_hba.conf)

# Найдите строку для local подключений postgres
# TYPE  DATABASE        USER            ADDRESS                 METHOD
local   all             postgres                                peer

# Замените peer (или ident) на md5. Строка должна стать такой:
# TYPE  DATABASE        USER            ADDRESS                 METHOD
local   all             postgres                                md5

# Перезагрузите конфигурацию PostgreSQL
sudo systemctl reload postgresql

```
Теперь вы можете получить доступ к Adminer через браузер по адресу: `http://<IP-АДРЕС_RASPBERRY_PI>/adminer.php`
-   **Система:** PostgreSQL
-   **Сервер:** localhost (или оставьте пустым)
-   **Пользователь:** postgres
-   **Пароль:** Пароль, который вы установили на шаге 2.4
-   **База данных:** Имя вашей БД, созданное на шаге 2.4


## 3. Установка и настройка FarmerBot API

### 3.1. Клонирование репозитория
```bash
# Вернуться в домашнюю директорию пользователя и перейти в директорию проектов
cd ~/projects

# Клонировать репозиторий с API сервером (замените URL на ваш)
git clone <URL_РЕПОЗИТОРИЯ> farmerbot-api
# Пример: git clone https://intst.ru/farmerbot/farmerbot-api

# Перейти в директорию проекта
cd farmerbot-api
```

### 3.2. Создание рабочих директорий
```bash
# Директории для загружаемых фотографий и логов
mkdir -p uploads/photos
mkdir -p logs

# Назначение правильных прав (если вы работаете под созданным пользователем, это может не понадобиться)
# sudo chown -R $USER:$USER .
```

### 3.3. Настройка переменных окружения
```bash
# Скопировать пример файла .env. Убедитесь, что в репозитории есть файл .env.example
# (Переименуйте .env.example.txt в .env.example, если он еще так называется)
cp .env.example .env

# Ограничение доступа для безопасности
chmod 600 .env

# Открыть файл .env для редактирования
nano .env

```

Отредактируйте файл `.env`, указав ваши параметры подключения к БД, RabbitMQ, **надежные API-ключи** и **разрешенные CORS origins**. Замените значения, заключенные в угловые скобки `<...>`.

```dotenv
# Порт, на котором будет работать API сервер
PORT=<ПОРТ_API_СЕРВЕРА>

# Настройки подключения к PostgreSQL
DB_HOST=<ХОСТ_БД>             # Обычно localhost
DB_PORT=<ПОРТ_БД>             # Обычно 5432
DB_NAME=<ИМЯ_БАЗЫ_ДАННЫХ>     # Имя БД, созданное на шаге 2.4
DB_USER=<ПОЛЬЗОВАТЕЛЬ_БД>     # Обычно postgres
DB_PASSWORD=<ПАРОЛЬ_БД>       # Пароль, установленный на шаге 2.4

# URL для подключения к RabbitMQ
RABBITMQ_URL=<URL_RABBITMQ>   # Обычно amqp://localhost

# Первичные API ключи с указанием ролей через двоеточие, разделенные запятыми
# Формат: ключ1:роль1,ключ2:роль2,...
# Роли: admin, management, read_only
# ВАЖНО: Используйте СЛОЖНЫЕ, СЛУЧАЙНЫЕ ключи в реальной среде! Не используйте примеры!
# Пример генерации надежного ключа (Linux/macOS): openssl rand -base64 32
API_KEYS=<КЛЮЧ_АДМИНА>:admin,<КЛЮЧ_МЕНЕДЖЕРА>:management,<КЛЮЧ_ЧТЕНИЯ>:read_only

# Настройки CORS (Cross-Origin Resource Sharing)
# Укажите адреса веб-интерфейсов или других сервисов, которым разрешено делать запросы к API.
# Можно указать несколько адресов через запятую.
# ВАЖНО: Если переменная не задана или пустая, CORS-запросы с других origins будут блокироваться браузером!
CORS_ALLOWED_ORIGINS=<АДРЕС_ИНТЕРФЕЙСА_1>,<АДРЕС_ИНТЕРФЕЙСА_2>

# --- Настройки JWT (для аутентификации пользователей по логину/паролю) ---
# Секретный ключ для подписи JWT токенов.
# ВАЖНО: Замените на ваш собственный СЛОЖНЫЙ, СЛУЧАЙНЫЙ ключ!
# Можно сгенерировать так: openssl rand -base64 32
JWT_SECRET=<ВАШ_СЛОЖНЫЙ_JWT_СЕКРЕТ>

# Время жизни JWT токена (например, 1d, 7h, 30m). По умолчанию '1d'.
JWT_EXPIRES_IN=1d

# --- Пример заполнения (НЕ ИСПОЛЬЗОВАТЬ ЭТИ КЛЮЧИ В ПРОДАКШЕНЕ!) ---
# PORT=3000
# DB_HOST=localhost
# DB_PORT=5432
# DB_NAME=farmerbot_db
# DB_USER=postgres
# DB_PASSWORD=StrongP@ssw0rd
# RABBITMQ_URL=amqp://localhost
# API_KEYS=aDm1nK3yS3cr3tP@ss:admin,m@n@g3K3yN0tS0S3cr3t:management,r3ad0nlyK3yF0rV13w:read_only
# CORS_ALLOWED_ORIGINS=http://localhost:5173,https://your-production-ui.com
# JWT_SECRET=MySuperSecretKeyForJwtExampleGenerationPleaseReplaceMe!
# JWT_EXPIRES_IN=7d
```
**Сохраните файл (`Ctrl+O`, `Enter`) и выйдите (`Ctrl+X`).**


### 3.4. Конфигурационные файлы (`configs/`)

Приложение использует конфигурационные файлы для некоторых настроек:
-   `configs/storage.json`: Настройки хранения фотографий (лимиты, очистка).
-   `configs/interfaces/*.json`: Определения параметров для различных интерфейсов подключения устройств (COM, USB, GPIO, RS485 и т.д.).

При первом запуске приложения, если эти файлы или директория `configs` отсутствуют, они будут **автоматически созданы с настройками по умолчанию**.

**Важно:** Некоторые **глобальные** настройки интерфейсов могут потребовать ручной корректировки **до** создания устройств соответствующего типа.

*   **`configs/interfaces/RS485.json`:**
    *   **КРИТИЧЕСКИ ВАЖНО:** Параметр `adapter_port` в секции `globalConfig` **ДОЛЖЕН БЫТЬ ИЗМЕНЕН** на реальный COM-порт, к которому подключен ваш RS-485 адаптер. **Без правильной настройки этого параметра связь с устройствами RS-485 работать НЕ БУДЕТ!**
    *   **Определение порта:**
        *   **Для USB-адаптеров:** Подключите адаптер и используйте `dmesg | grep tty` или `ls /dev/ttyUSB*` / `ls /dev/ttyACM*`. Порт будет вида `/dev/ttyUSB0` или `/dev/ttyACM0`.
        *   **Для встроенного RS-485 на Raspberry Pi (или подключенного к GPIO UART):**
            1.  Убедитесь, что последовательный порт включен и не используется для консоли в `sudo raspi-config` (см. шаг 1.4).
            2.  Выполните `ls -l /dev/serial*`. Вы увидите, на какой `tty` порт (например, `ttyS0` или `ttyAMA0`, `ttyAMA1`) указывает `/dev/serial0`. Это и будет ваш `adapter_port` (например, `/dev/ttyS0` или `/dev/ttyAMA1`).
    *   Остальные параметры в `globalConfig` (`baud_rate`, `parity` и т.д.) также должны соответствовать настройкам **всей** вашей шины RS-485.
    ```bash
    # Пример редактирования файла:
    nano configs/interfaces/RS485.json
    # Найдите "globalConfig" -> "adapter_port" и укажите ваш порт
    ```

*   **Другие интерфейсы (`COM.json`, `GPIO.json`, `I2C.json` и т.д.):**
    *   Большинство настроек для этих интерфейсов (`com_port`, `gpio_pin`, `i2c_address`, `vendor_id` и т.д.) задаются **для каждого устройства индивидуально** при его создании через API (в поле `interface_config`).
    *   Ручное редактирование `globalConfig` в этих файлах обычно **не требуется**, если только у вас нет специфических глобальных требований ко всем устройствам данного типа интерфейса.

*   **`configs/storage.json`:**
    *   Настройки хранилища (лимиты места, правила очистки) можно изменять через API (`PUT /api/storage/settings`) после запуска сервера. Ручное редактирование возможно, но используйте API для избежания ошибок формата.

*   `configs/engine.json`: Настройки движка сценариев и опроса устройств.
    *   `maxDataAgeMinutes`: Максимальный допустимый возраст данных устройства (в минутах) для срабатывания триггера сценария. Если данные старше, сценарий перейдет в статус 'failed'. По умолчанию: 60.
    *   `globalStatusPollIntervalMinutes`: Глобальный интервал (в минутах) для автоматического опроса статуса (`getStatus`) всех активных устройств. По умолчанию: 30.
    *   `globalDataPollIntervalMinutes`: Глобальный интервал (в минутах) для автоматического опроса данных (`getData`) активных сенсоров. По умолчанию: 5.
    Эти глобальные интервалы могут быть переопределены для каждого устройства индивидуально через API.

**Рекомендация:** Сначала запустите API, затем проверьте и при необходимости скорректируйте `configs/interfaces/RS485.json` (если используете RS485), и только потом создавайте устройства через API.


### 3.5. Установка зависимостей
Установите зависимости проекта, указанные в `package.json`.
```bash
npm install
```
*Примечание: Во время установки могут собираться нативные модули (например, `sharp`, `serialport`). Убедитесь, что все зависимости из шага 2.2 установлены.*

### 3.6. Установка дополнительных зависимостей для аутентификации
```bash
# Установка библиотек для хеширования паролей и работы с JWT
npm install bcrypt jsonwebtoken
```
*Примечание: `bcrypt` может потребовать инструментов сборки (`build-essential`, `python3` в Linux). Убедитесь, что они установлены (см. шаг 2.2).*

### 3.7. Инициализация базы данных и создание API-ключей
```bash
# Очистка БД (ВНИМАНИЕ: удалит все данные! Выполнять только при первой установке или если нужно начать с чистого листа)
# npm run clear-db

# Создание API-ключей, указанных в .env, в базе данных
npm run create-keys

# Создание тестового JPEG файла (нужен для некоторых тестов)
node scripts/createTestJpeg.js
```

### 3.8. Инициализация первого администратора (для веб-интерфейса)
    Пользователи, создаваемые здесь, предназначены для входа через веб-интерфейс или другие клиентские приложения с использованием логина/пароля и JWT. **Они НЕ используются для прямого доступа к API** (для этого используются API-ключи).

    1.  **Установка пароля администратора (рекомендуется):**
        Задайте надежный пароль для первого пользователя через переменную окружения `ADMIN_USER_PASSWORD`. Имя пользователя по умолчанию `admin`, но его можно изменить через `ADMIN_USER_USERNAME`.
        ```bash
        # Пример установки переменных перед запуском скрипта (Linux/macOS)
        export ADMIN_USER_USERNAME=superadmin
        export ADMIN_USER_PASSWORD='MySecretPassword123!'

        # Пример установки переменных перед запуском скрипта (Windows PowerShell)
        # $env:ADMIN_USER_USERNAME = 'superadmin'
        # $env:ADMIN_USER_PASSWORD = 'MySecretPassword123!'
        ```
        **ВАЖНО:** Если переменные не установлены, будет создан пользователь `admin` с паролем `password`. **Не используйте пароль по умолчанию в реальной среде!**

    2.  **Запуск скрипта:**
        ```bash
        npm run create-admin
        ```
        Скрипт создаст пользователя с указанными данными (или данными по умолчанию) и ролью `admin`, если пользователь с таким именем еще не существует.

## 4. Запуск и автоматизация

### 4.1. Ручной запуск приложения
Для проверки можно запустить сервер и воркер вручную в двух разных терминалах (или используя `concurrently`, как в `package.json`).
```bash
# В первом терминале (или в фоне) - запуск API сервера
npm run start:app

# Во втором терминале (или в фоне) - запуск воркера
npm run start:worker

# Или одной командой, если установлен concurrently (см. package.json)
npm start

# Запуск автоматических тестов
npm test

```
Приложение должно запуститься и вывести логи в консоль и/или в файлы в директории `logs`.

Падение теста для Rate Limiter нормально, но остальные тесты должны завершиться успешно.
Пример этого упавшего теста:
 API Rate Limiting
       should allow up to 500 requests and then return 429:

      Должны быть запросы, заблокированные лимитером (429)
      + expected - actual


### 4.2. Настройка автоматического запуска через PM2
PM2 - это менеджер процессов для Node.js, который позволяет легко управлять приложением и автоматически перезапускать его.
```bash
# Установка PM2 глобально
sudo npm install -g pm2

# Проверка установки
pm2 --version

# Запуск приложения (сервера и воркера) через PM2
# Запускаем основной скрипт 'start' из package.json, который использует concurrently
pm2 start npm --name "farmerbot-api" -- start

# Настройка автозапуска PM2 при перезагрузке системы
pm2 startup
# Система предложит выполнить команду от имени sudo, скопируйте и выполните её.

# Сохранение текущей конфигурации PM2 (чтобы приложения запускались после перезагрузки)
pm2 save
```

### 4.3. Управление приложением через PM2
```bash
# Проверка статуса всех приложений под управлением PM2
pm2 status

# Просмотр логов конкретного приложения (API сервера и воркера вместе)
pm2 logs farmerbot-api

# Мониторинг ресурсов, используемых приложениями
pm2 monit

# Остановка приложения
pm2 stop farmerbot-api

# Перезапуск приложения
pm2 restart farmerbot-api

# Удаление приложения из PM2 (не удаляет файлы проекта)
pm2 delete farmerbot-api
```
## 4.5. Настройка HTTPS с самоподписанным сертификатом

Для повышения безопасности, особенно если API будет доступен извне локальной сети, рекомендуется использовать HTTPS. Для локальной сети можно использовать самоподписанные сертификаты.

### 4.5.1. Генерация сертификата и ключа

1.  **Установите OpenSSL** (если еще не установлен):
    ```bash
    sudo apt update
    sudo apt install -y openssl
    ```
2.  **Перейдите в директорию проекта FarmerBot API:**
    ```bash
    cd ~/projects/farmerbot-api
    ```
3.  **Создайте директорию для сертификатов:**
    ```bash
    mkdir certs
    ```
4.  **Сгенерируйте приватный ключ и самоподписанный сертификат:**
    Выполните следующую команду. Она создаст ключ `server.key` и сертификат `server.crt` в директории `certs`, действительные в течение 365 дней. На запросы информации (страна, город и т.д.) можно вводить любые данные или нажимать Enter.
    ```bash
    openssl req -x509 -nodes -days 365 -newkey rsa:2048 -keyout certs/server.key -out certs/server.crt -subj "/C=RU/ST=State/L=City/O=LocalDev/OU=Dev/CN=localhost"
    ```
    *   **`-nodes`**: Не шифровать приватный ключ (чтобы сервер мог его прочитать без пароля).
    *   **`-days 365`**: Срок действия сертификата.
    *   **`-newkey rsa:2048`**: Создать новый RSA ключ длиной 2048 бит.
    *   **`-keyout certs/server.key`**: Сохранить приватный ключ в `certs/server.key`.
    *   **`-out certs/server.crt`**: Сохранить сертификат в `certs/server.crt`.
    *   **`-subj "..."`**: Автоматически заполнить поля субъекта (можно использовать IP-адрес вместо `localhost`, если клиенты будут обращаться по IP).

5.  **Установите права доступа (рекомендуется):**
    Ограничьте доступ к приватному ключу.
    ```bash
    chmod 600 certs/server.key
    ```

### 4.5.2. Перезапуск сервера

Код в `src/app.js` уже настроен на автоматическое использование файлов `certs/server.key` и `certs/server.crt`, если они существуют. Просто перезапустите ваш сервер:

*   **Если используете PM2:**
    ```bash
    pm2 restart farmerbot-api
    ```
*   **Если запускаете вручную:**
    Остановите текущие процессы (Ctrl+C) и запустите снова:
    ```bash
    npm start
    ```

Сервер должен запуститься и в логах указать, что работает по HTTPS.

### 4.5.3. Доступ к API и Swagger UI

*   Теперь доступ к API и Swagger UI осуществляется по **HTTPS**:
    *   `https://<IP-АДРЕС_СЕРВЕРА>:<ПОРТ>/api-docs`
    *   `https://<IP-АДРЕС_СЕРВЕРА>:<ПОРТ>/`
*   **Предупреждение браузера:** При первом доступе по HTTPS браузер выдаст предупреждение о безопасности ("Ваше подключение не защищено", "NET::ERR_CERT_AUTHORITY_INVALID" и т.п.), так как сертификат самоподписанный и не выдан доверенным центром сертификации. Это **нормально** для самоподписанных сертификатов.
*   **Обход предупреждения:** В браузере нужно будет нажать что-то вроде "Дополнительно" -> "Перейти на сайт..." (текст зависит от браузера), чтобы добавить исключение безопасности для этого адреса.

## 5. Тестирование и проверка работоспособности

### 5.1. Тестирование API
Убедитесь, что сервер работает и отвечает на запросы.
```bash
# Проверка доступности главной страницы (без ключа)
curl http://localhost:3000
# Ожидаемый ответ: FarmerBot API работает! ...

# Проверка API с ключом (замените <ВАШ_КЛЮЧ> на один из ваших ключей)
curl -H "x-api-key: <ВАШ_КЛЮЧ>" http://localhost:3000/api/devices
# Ожидаемый ответ: JSON-массив (возможно, пустой)
```
Откройте документацию Swagger в браузере: `http://<IP-АДРЕС_RASPBERRY_PI>:3000/api-docs` (или `http://localhost:3000/api-docs`, если доступ с самого Pi). Используйте ваши API-ключи для авторизации запросов в Swagger UI.

### 5.2. Запуск автоматических тестов
```bash
# Установка тестовых зависимостей (если еще не установлены)
# npm install --save-dev mocha chai axios supertest cross-env ...

# Запуск тестов (использует тестовую БД, если настроено в package.json)
npm test
```

### 5.3. Проверка работы камеры (если подключена)
```bash
# Для USB-камеры (замените -r на поддерживаемое разрешение)
fswebcam -r 1280x720 --no-banner test_usb_cam.jpg

# Для камеры Raspberry Pi (если используется raspistill)
# raspistill -o test_raspi_cam.jpg -t 2000

# Для камеры Raspberry Pi (если используется libcamera)
# libcamera-still -o test_raspi_cam.jpg -t 2000
```
Проверьте созданные файлы `test_*.jpg`.

### 5.4. Перезагрузка системы
Чтобы убедиться, что PM2 настроен правильно и приложение запускается автоматически.
```bash
sudo reboot
```
После перезагрузки проверьте статус через `pm2 status`.

## 6. Настройка резервного копирования БД (PostgreSQL)

Регулярное резервное копирование базы данных критически важно.

### 6.1. Создание директории и скрипта резервного копирования
```bash
# Создание директории для резервных копий
sudo mkdir -p /var/backups/postgresql
sudo chown postgres:postgres /var/backups/postgresql

# Создание скрипта резервного копирования
sudo nano /usr/local/bin/pg_backup.sh
```

Вставьте следующее содержимое в скрипт, **заменив `<ИМЯ_БАЗЫ_ДАННЫХ>` и `<ПАРОЛЬ_БД>` на ваши значения из файла `.env`**:
```bash
#!/bin/bash

# Параметры
BACKUP_DIR="/var/backups/postgresql"
DATE=$(date +"%Y-%m-%d_%H-%M-%S")
DB_NAME="<ИМЯ_БАЗЫ_ДАННЫХ>" # Укажите имя вашей БД
USER="postgres"
PASSWORD="<ПАРОЛЬ_БД>"     # Укажите пароль пользователя postgres
DAYS_TO_KEEP=7             # Количество дней хранения бэкапов

# Экспорт переменной окружения для пароля (менее безопасный вариант)
# export PGPASSWORD=$PASSWORD

# Создание резервной копии
# Используем pg_dump. Флаг -F c создает архивный формат, удобный для pg_restore.
# Перенаправляем stderr в stdout, чтобы ловить ошибки
pg_dump -U $USER -h localhost -F c $DB_NAME > $BACKUP_DIR/${DB_NAME}_backup_$DATE.dump 2>&1

# Проверка кода возврата pg_dump
if [ $? -ne 0 ]; then
    echo "Ошибка при создании резервной копии БД ${DB_NAME}!"
    # Можно добавить отправку уведомления об ошибке
    exit 1
else
    echo "Резервная копия БД ${DB_NAME} успешно создана: ${DB_NAME}_backup_$DATE.dump"
fi

# Удаление резервных копий старше DAYS_TO_KEEP дней
echo "Удаление старых резервных копий (старше $DAYS_TO_KEEP дней)..."
find $BACKUP_DIR -type f -name "${DB_NAME}_backup_*.dump" -mtime +$DAYS_TO_KEEP -exec rm -v {} \;

echo "Скрипт резервного копирования завершен."
```

### 6.2. Настройка прав и автоматизация через cron
```bash
# Установка прав на выполнение скрипта
sudo chmod +x /usr/local/bin/pg_backup.sh

# Настройка файла .pgpass для безопасного хранения пароля (рекомендуется)
sudo -i -u postgres

echo "localhost:5432:<ИМЯ_БАЗЫ_ДАННЫХ>:postgres:<ПАРОЛЬ_БД>" > ~/.pgpass
# Замените <ИМЯ_БАЗЫ_ДАННЫХ> и <ПАРОЛЬ_БД> на ваши!
# Можно использовать '*' вместо имени БД: localhost:5432:*:postgres:<ПАРОЛЬ_БД>

# Установка правильных прав доступа для файла .pgpass
chmod 600 ~/.pgpass
exit # Возврат к вашему пользователю

# Редактирование скрипта для использования .pgpass
# sudo nano /usr/local/bin/pg_backup.sh
# Закомментируйте строку: # export PGPASSWORD=$PASSWORD
# Убедитесь, что в команде pg_dump нет параметра -W (запрос пароля)

# Настройка автоматического выполнения через cron от имени пользователя postgres
sudo crontab -u postgres -e

# Добавьте строку для запуска в указанное время (например, в 2 часа ночи ежедневно)
# Формат: минуты часы день_месяца месяц день_недели команда
# 0 2 * * * /usr/local/bin/pg_backup.sh >> /var/log/pg_backup.log 2>&1
# Добавьте строку выше в редактор crontab, сохраните и выйдите.

# Проверка работы резервного копирования вручную
sudo -u postgres /usr/local/bin/pg_backup.sh
ls -l /var/backups/postgresql
# Проверьте лог /var/log/pg_backup.log на наличие ошибок
```

## 7. Настройка резервного копирования на USB флэшку (Опционально)

Резервное копирование на внешний носитель повышает надежность.

### 7.1. Подготовка флэшки и настройка автоматического монтирования
```bash
# Подключите флэшку к Raspberry Pi

# Определите идентификатор устройства флэшки (например, /dev/sda1)
lsblk

# Создайте точку монтирования
sudo mkdir -p /mnt/backup_usb

# Получите UUID флэшки (замените /dev/sda1 на ваш идентификатор)
sudo blkid /dev/sda1
# Скопируйте значение UUID="XXXX-XXXX"

# Настройте автоматическое монтирование, добавив строку в /etc/fstab
sudo nano /etc/fstab

# Добавьте строку в конец файла (замените XXXX-XXXX на ваш UUID):
# UUID=XXXX-XXXX /mnt/backup_usb vfat defaults,auto,users,rw,nofail,umask=000 0 0
# Если файловая система другая (ntfs, ext4), укажите её вместо vfat.
# umask=000 дает полные права, возможно, стоит использовать более строгие права.

# Сохраните файл (Ctrl+O, Enter) и выйдите (Ctrl+X)

# Проверьте правильность монтирования (флэшка должна смонтироваться)
sudo mount -a
df -h /mnt/backup_usb # Проверьте, что флэшка видна

# Создайте на флэшке директории для резервных копий
# Убедитесь, что у пользователя, от имени которого будет запускаться скрипт копирования, есть права на запись
# Пример: sudo mkdir -p /mnt/backup_usb/postgres_backups /mnt/backup_usb/photos_backups
# Пример: sudo chown -R <ИМЯ_ПОЛЬЗОВАТЕЛЯ>:<ИМЯ_ПОЛЬЗОВАТЕЛЯ> /mnt/backup_usb
# Пример: sudo chown -R farmerbot:farmerbot /mnt/backup_usb
mkdir -p /mnt/backup_usb/postgres_backups
mkdir -p /mnt/backup_usb/photos_backups
```

### 7.2. Скрипт резервного копирования базы данных на флэшку
```bash
# Создайте скрипт
sudo nano /usr/local/bin/pg_backup_to_usb.sh
```
Содержимое скрипта (замените `<ИМЯ_БАЗЫ_ДАННЫХ>`):
```bash
#!/bin/bash

# Параметры
USB_BACKUP_DIR="/mnt/backup_usb/postgres_backups"
LOCAL_BACKUP_DIR="/var/backups/postgresql"
DB_NAME="<ИМЯ_БАЗЫ_ДАННЫХ>"
RETENTION_DAYS_USB=30 # Сколько дней хранить бэкапы на флэшке

# Проверка доступности флэшки
if ! mountpoint -q /mnt/backup_usb; then
    echo "$(date): ОШИБКА: USB флэшка не смонтирована в /mnt/backup_usb."
    exit 1
fi
if [ ! -d "$USB_BACKUP_DIR" ]; then
    echo "$(date): ОШИБКА: Директория $USB_BACKUP_DIR не найдена на флэшке."
    exit 1
fi

# Найти последнюю локальную резервную копию
LATEST_BACKUP=$(find $LOCAL_BACKUP_DIR -maxdepth 1 -type f -name "${DB_NAME}_backup_*.dump" -printf '%T@ %p\n' | sort -nr | head -n 1 | cut -d' ' -f2-)

if [ -z "$LATEST_BACKUP" ]; then
    echo "$(date): ОШИБКА: Локальная резервная копия БД не найдена в $LOCAL_BACKUP_DIR."
    exit 1
fi

BACKUP_FILENAME=$(basename "$LATEST_BACKUP")
DEST_PATH="$USB_BACKUP_DIR/$BACKUP_FILENAME"

# Проверяем, существует ли уже такой файл на флэшке
if [ -f "$DEST_PATH" ]; then
    echo "$(date): Информация: Резервная копия $BACKUP_FILENAME уже существует на флэшке. Пропуск копирования."
else
    # Копирование на флэшку
    echo "$(date): Копирование $LATEST_BACKUP в $USB_BACKUP_DIR..."
    cp "$LATEST_BACKUP" "$DEST_PATH"

    # Проверка успешности копирования
    if [ $? -eq 0 ]; then
        echo "$(date): УСПЕХ: Резервное копирование БД на флэшку выполнено: $BACKUP_FILENAME"
    else
        echo "$(date): ОШИБКА: Ошибка при копировании $LATEST_BACKUP на флэшку."
        exit 1
    fi
fi

# Удаление старых резервных копий с флэшки
echo "$(date): Удаление резервных копий БД старше $RETENTION_DAYS_USB дней с флэшки..."
find "$USB_BACKUP_DIR" -type f -name "${DB_NAME}_backup_*.dump" -mtime +$RETENTION_DAYS_USB -exec rm -v {} \;

echo "$(date): Резервное копирование БД на флэшку завершено."

```

### 7.3. Скрипт резервного копирования фотографий на флэшку
```bash
# Создайте скрипт (выполнять от имени пользователя farmerbot)
sudo nano /usr/local/bin/photos_backup_to_usb.sh
# Или sudo nano, если правами будет управлять sudo
```
Содержимое скрипта (замените `<ИМЯ_ПОЛЬЗОВАТЕЛЯ>` на имя пользователя, под которым работает API, например `farmerbot`):
```bash
#!/bin/bash

# Параметры
USB_BACKUP_DIR="/mnt/backup_usb/photos_backups"
PHOTOS_DIR="/home/<ИМЯ_ПОЛЬЗОВАТЕЛЯ>/projects/farmerbot-api/uploads/photos"
# Убедитесь, что путь к uploads/photos указан верно!
RETENTION_DAYS_USB=60 # Сколько дней хранить бэкапы на флэшке

# Проверка доступности флэшки
if ! mountpoint -q /mnt/backup_usb; then
    echo "$(date): ОШИБКА: USB флэшка не смонтирована в /mnt/backup_usb."
    exit 1
fi
if [ ! -d "$USB_BACKUP_DIR" ]; then
    echo "$(date): ОШИБКА: Директория $USB_BACKUP_DIR не найдена на флэшке."
    exit 1
fi
if [ ! -d "$PHOTOS_DIR" ]; then
    echo "$(date): ОШИБКА: Исходная директория фотографий $PHOTOS_DIR не найдена."
    exit 1
fi

# Синхронизация фотографий с помощью rsync
# -a: архивный режим (сохраняет права, владельца, время и т.д.)
# -v: подробный вывод
# --delete: удалять файлы на флэшке, если их нет в источнике
# --ignore-existing: не перезаписывать файлы, если они уже есть (для ускорения)
# --exclude '*/thumb/*' --exclude '*/medium/*': исключаем миниатюры, бэкапим только оригиналы
echo "$(date): Синхронизация фотографий из $PHOTOS_DIR в $USB_BACKUP_DIR..."
rsync -rtv --delete --ignore-existing --exclude '*/thumb/*' --exclude '*/medium/*' --temp-dir=/tmp "$PHOTOS_DIR/" "$USB_BACKUP_DIR/"

# Проверка успешности синхронизации
if [ $? -eq 0 ]; then
    echo "$(date): УСПЕХ: Резервное копирование фотографий на флэшку выполнено."
    # Создаем файл-маркер для отслеживания последнего успешного backup
    touch "$USB_BACKUP_DIR/last_sync_$(date +"%Y-%m-%d")"
else
    echo "$(date): ОШИБКА: Ошибка при синхронизации фотографий с помощью rsync."
    exit 1
fi

# Удаление старых файлов-маркеров (для отслеживания)
if [ $RETENTION_DAYS_USB -gt 0 ]; then
    echo "$(date): Удаление старых файлов-маркеров (старше $RETENTION_DAYS_USB дней)..."
    find "$USB_BACKUP_DIR" -maxdepth 1 -type f -name "last_sync_*" -mtime +$RETENTION_DAYS_USB -exec rm -v {} \;
fi

echo "$(date): Резервное копирование фотографий на флэшку завершено."

```

### 7.4. Настройка прав и автоматизация через cron
```bash
# Установка прав на выполнение скриптов
sudo chmod +x /usr/local/bin/pg_backup_to_usb.sh
sudo chmod +x /usr/local/bin/photos_backup_to_usb.sh

# Настройка регулярного выполнения через cron
# Откройте планировщик cron для пользователя postgres для бэкапа БД
sudo crontab -u postgres -e
# Добавьте строку (например, копирование БД на флэшку в 3 часа ночи)
# 0 3 * * * /usr/local/bin/pg_backup_to_usb.sh >> /var/log/pg_usb_backup.log 2>&1

# Откройте планировщик cron для пользователя farmerbot (или под кем работает API) для бэкапа фото
crontab -e
# Добавьте строку (например, копирование фото на флэшку в 4 часа ночи)
# 0 4 * * * /usr/local/bin/photos_backup_to_usb.sh >> /home/<ИМЯ_ПОЛЬЗОВАТЕЛЯ>/photos_usb_backup.log 2>&1

# Сохраните и закройте файлы crontab.
```

### 7.5. Тестирование резервного копирования
```bash
# Проверка скрипта резервного копирования БД (от имени postgres)
sudo -u postgres /usr/local/bin/pg_backup_to_usb.sh

# Проверка скрипта резервного копирования фотографий (от имени farmerbot)
su - <ИМЯ_ПОЛЬЗОВАТЕЛЯ> -c /usr/local/bin/photos_backup_to_usb.sh
# или sudo -u <ИМЯ_ПОЛЬЗОВАТЕЛЯ> /usr/local/bin/photos_backup_to_usb.sh

# Проверка содержимого флэшки и логов
ls -la /mnt/backup_usb/postgres_backups/
ls -la /mnt/backup_usb/photos_backups/
cat /var/log/pg_usb_backup.log
cat /home/<ИМЯ_ПОЛЬЗОВАТЕЛЯ>/photos_usb_backup.log
```

## 8. Проверка статуса резервного копирования (Скрипт)

Этот скрипт поможет быстро оценить состояние бэкапов на флэшке.

```bash
# Создание скрипта проверки
sudo nano /usr/local/bin/check_backups.sh
```

Содержимое скрипта (замените `<ИМЯ_БАЗЫ_ДАННЫХ>` на ваше):
```bash
#!/bin/bash

USB_MOUNT="/mnt/backup_usb"
DB_BACKUP_DIR="$USB_MOUNT/postgres_backups"
PHOTOS_BACKUP_DIR="$USB_MOUNT/photos_backups"
DB_NAME="<ИМЯ_БАЗЫ_ДАННЫХ>" # Укажите имя вашей БД
LOG_FILE="/var/log/backup_check.log"

# Функция логирования
log_message() {
    echo "$(date): $1" | sudo tee -a $LOG_FILE
}

log_message "=== Проверка статуса резервного копирования ==="

# Проверка монтирования флэшки
if ! mountpoint -q $USB_MOUNT; then
    log_message "❌ ОШИБКА: USB флэшка не смонтирована в $USB_MOUNT"
    exit 1
fi
log_message "✅ USB флэшка смонтирована: $(df -h $USB_MOUNT | grep $USB_MOUNT)"

# Проверка последнего резервного копирования БД
log_message "--- Резервное копирование базы данных ---"
LATEST_DB_BACKUP=$(find $DB_BACKUP_DIR -maxdepth 1 -type f -name "${DB_NAME}_backup_*.dump" -printf '%T@ %p\n' | sort -nr | head -n 1 | cut -d' ' -f2-)

if [ -z "$LATEST_DB_BACKUP" ]; then
    log_message "❌ ОШИБКА: Резервная копия БД не найдена в $DB_BACKUP_DIR"
else
    BACKUP_DATE_SEC=$(stat -c %Y "$LATEST_DB_BACKUP")
    BACKUP_DATE_HUMAN=$(date -d @$BACKUP_DATE_SEC +"%Y-%m-%d %H:%M:%S")
    BACKUP_SIZE=$(du -h "$LATEST_DB_BACKUP" | cut -f1)
    log_message "✅ Последняя резервная копия БД: $(basename "$LATEST_DB_BACKUP")"
    log_message "   Дата: $BACKUP_DATE_HUMAN"
    log_message "   Размер: $BACKUP_SIZE"

    # Проверка актуальности (старше 25 часов)
    NOW_SEC=$(date +%s)
    DIFF_SEC=$(( $NOW_SEC - $BACKUP_DATE_SEC ))
    if [ $DIFF_SEC -gt 90000 ]; then # 25 часов = 90000 секунд
        log_message "⚠️ ПРЕДУПРЕЖДЕНИЕ: Резервная копия БД старше 25 часов!"
    fi
fi

# Проверка последнего резервного копирования фотографий
log_message "--- Резервное копирование фотографий ---"
LATEST_PHOTO_MARKER=$(find $PHOTOS_BACKUP_DIR -maxdepth 1 -type f -name "last_sync_*" -printf '%T@ %p\n' | sort -nr | head -n 1 | cut -d' ' -f2-)

if [ -z "$LATEST_PHOTO_MARKER" ]; then
    log_message "❌ ОШИБКА: Маркер последней синхронизации фото не найден в $PHOTOS_BACKUP_DIR"
else
    MARKER_DATE_SEC=$(stat -c %Y "$LATEST_PHOTO_MARKER")
    MARKER_DATE_HUMAN=$(date -d @$MARKER_DATE_SEC +"%Y-%m-%d")
    log_message "✅ Последняя синхронизация фотографий была: $MARKER_DATE_HUMAN"

    # Проверка актуальности (старше 25 часов)
    NOW_SEC=$(date +%s)
    DIFF_SEC=$(( $NOW_SEC - $MARKER_DATE_SEC ))
    if [ $DIFF_SEC -gt 90000 ]; then # 25 часов
        log_message "⚠️ ПРЕДУПРЕЖДЕНИЕ: Синхронизация фотографий старше 25 часов!"
    fi

    # Примерный размер бэкапа фото
    PHOTOS_BACKUP_SIZE=$(du -sh "$PHOTOS_BACKUP_DIR" | cut -f1)
    log_message "   Общий размер бэкапа фото: $PHOTOS_BACKUP_SIZE"
fi


# Проверка свободного места на флэшке
log_message "--- Информация о флэшке ---"
SPACE_INFO=$(df -h $USB_MOUNT | grep $USB_MOUNT)
AVAILABLE=$(echo $SPACE_INFO | awk '{print $4}')
USED_PERCENT=$(echo $SPACE_INFO | awk '{print $5}')

log_message "Свободно: $AVAILABLE"
log_message "Использовано: $USED_PERCENT"

# Предупреждение, если занято более 90%
USED_NUM=$(echo $USED_PERCENT | sed 's/%//')
if [ $USED_NUM -ge 90 ]; then
    log_message "⚠️ ПРЕДУПРЕЖДЕНИЕ: На флэшке занято $USED_PERCENT места!"
fi

log_message "=== Проверка завершена ==="
```

```bash
# Установка прав на выполнение
sudo chmod +x /usr/local/bin/check_backups.sh

# Запуск проверки
sudo /usr/local/bin/check_backups.sh

# Просмотр лога проверки
cat /var/log/backup_check.log
```
Вы можете добавить вызов этого скрипта в `cron` для регулярной проверки и отправки результатов на email или в систему мониторинга.

## 9. Устранение типичных проблем

### 9.1. Проблемы с доступом к USB-устройствам
```bash
# Проверка списка USB-устройств
lsusb

# Проверка последовательных портов
ls -l /dev/ttyUSB*
ls -l /dev/ttyACM*

# Назначение прав, если необходимо (может потребоваться udev правило для постоянного решения)
sudo chmod 666 /dev/ttyUSB0
sudo chmod 666 /dev/ttyACM0
# Проверьте, что пользователь состоит в группе dialout (см. Шаг 1.3)
```

### 9.2. Проблемы с камерой
```bash
# Проверка доступных камер
v4l2-ctl --list-devices

# Проверка поддерживаемых форматов для камеры (замените /dev/video0 на вашу камеру)
v4l2-ctl --device=/dev/video0 --list-formats-ext

# Перезагрузка модуля камеры Raspberry Pi (если используется)
# sudo modprobe -r bcm2835-v4l2
# sudo modprobe bcm2835-v4l2

# Проверка vcgencmd (для RPi камеры)
vcgencmd get_camera
```

### 9.3. Проблемы с базой данных
```bash
# Проверка статуса PostgreSQL
sudo systemctl status postgresql

# Перезапуск PostgreSQL
sudo systemctl restart postgresql

# Проверка логов PostgreSQL (путь может отличаться)
# sudo tail -n 50 /var/log/postgresql/postgresql-XX-main.log 

# Сброс пароля пользователя postgres (если забыли)
# sudo -u postgres psql -c "ALTER USER postgres WITH PASSWORD '<НОВЫЙ_ПАРОЛЬ>';"
# Не забудьте обновить .env и ~/.pgpass после сброса!
```

### 9.4. Проблемы с RabbitMQ
```bash
# Проверка статуса RabbitMQ
sudo systemctl status rabbitmq-server

# Перезапуск RabbitMQ
sudo systemctl restart rabbitmq-server

# Проверка логов RabbitMQ
# sudo journalctl -u rabbitmq-server
# или проверьте файлы в /var/log/rabbitmq/

# Проверка доступных очередей и сообщений (требует rabbitmqctl)
# sudo rabbitmqctl list_queues name messages_ready messages_unacknowledged
```

### 9.5. Проблемы с сетевым доступом
```bash
# Проверка, слушает ли приложение порт (замените 3000 на ваш порт из .env)
sudo netstat -tulpn | grep 3000

# Проверка настроек фаервола (если используется ufw)
sudo ufw status

# Разрешение порта в ufw (если нужно)
# sudo ufw allow 3000/tcp
# sudo ufw enable
```

### 9.6. Проблемы с CORS
Если веб-интерфейс не может подключиться к API, проверьте:
- Значение переменной `CORS_ALLOWED_ORIGINS` в файле `.env`. Убедитесь, что адрес вашего интерфейса (например, `http://localhost:5173`) указан правильно и без опечаток.
- Логи сервера при запуске. Сервер должен вывести сообщение `CORS middleware initialized. Allowed Origins: ...`. Если вы видите сообщение `CORS_ALLOWED_ORIGINS не установлена...` или `CORS будет отключен`, значит переменная `.env` не установлена или не содержит валидных адресов.
- Консоль разработчика в браузере на наличие ошибок CORS.

## 10. Дополнительная информация

### 10.1. Важные URL и порты
- Web-интерфейс API: `http://<IP-АДРЕС_RASPBERRY_PI>:<ПОРТ_API>` (например, `http://192.168.1.100:3000`)
- Документация API Swagger: `http://<IP-АДРЕС_RASPBERRY_PI>:<ПОРТ_API>/api-docs`
- Веб-интерфейс PostgreSQL (Adminer, если установлен): `http://<IP-АДРЕС_RASPBERRY_PI>/adminer.php`

### 10.2. Типы ролей API-ключей
- `admin` - администратор (полный доступ ко всем маршрутам API).
- `management` - управление (создание/редактирование устройств, отправка команд, но без доступа к управлению API-ключами).
- `read_only` - только чтение (только GET-запросы к API).

### 10.3. Структура директорий проекта
- `/src` - исходный код приложения (контроллеры, модели, модули, маршруты и т.д.).
- `/configs` - конфигурационные файлы (`storage.json`, `interfaces/*.json`).
- `/uploads/photos` - хранилище фотографий, созданных камерами.
- `/logs` - файлы журналов (логов) работы приложения.
- `/test` - автоматические тесты.
- `/scripts` - вспомогательные скрипты (инициализация БД, ключей).

### 10.4. Полезные команды
```bash
# Проверка свободного места на диске
df -h

# Мониторинг использования ресурсов системы (установите, если нет: sudo apt install htop)
htop

# Просмотр последних логов сервера (подставьте текущую дату)
tail -f logs/combined-$(date +"%Y-%m-%d").log

# Создание дополнительных API-ключей
# 1. Добавьте ключ:роль в переменную API_KEYS в файле .env
# nano .env
# 2. Перезапустите скрипт создания ключей (не удалит существующие)
# npm run create-keys

# Проверка состояния и версии Node.js
node -v
npm -v

# Проверка статуса всех системных служб
systemctl status postgresql rabbitmq-server apache2 # (если установлен Adminer)

# Просмотр подключенных USB-устройств
lsusb

# Просмотр сообщений ядра (полезно при проблемах с оборудованием)
dmesg | tail
```

### 10.5. Методы аутентификации
    FarmerBot API поддерживает два основных метода аутентификации:

    1.  **По API-ключам (`x-api-key`):** Основной метод для доступа к API с серверов, скриптов или для интеграции с другими системами. Ключи имеют роли (`admin`, `management`, `read_only`), которые определяют доступные операции API. Управляются через `/api/keys` (требуется `admin` API-ключ).
    2.  **По логину/паролю (JWT):** Предназначен для аутентификации пользователей (например, в веб-интерфейсе). Пользователь получает JWT-токен через `POST /api/auth/login`, который затем используется для подтверждения сессии (передается в заголовке `Authorization: Bearer <token>`). **Управление пользователями** (создание, изменение, удаление) осуществляется через маршруты `/api/admin/users` и **требует наличия валидного `admin` API-ключа** в заголовке `x-api-key`, а не JWT токена пользователя.
    
---

> ❗ **Важное примечание:** Рекомендуется создавать API-ключи **достаточной длины и сложности**, например случайные строки длиной **минимум 32 символа**. **Никогда не используйте простые слова (типа 'cucumber', 'password') как API-ключи в продакшн-окружении!** Используйте `.env` файл только для локальной разработки или обеспечьте его безопасное хранение и управление на сервере. Перед созданием устройств проверьте и при необходимости скорректируйте глобальные настройки в файлах конфигурации интерфейсов (особенно `RS485.json`). Настройте `CORS_ALLOWED_ORIGINS` для доступа с вашего веб-интерфейса.