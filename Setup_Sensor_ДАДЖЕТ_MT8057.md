# Инструкция по установке датчика CO₂ и температуры Даджет KIT MT8057S для FarmerBot API

Этот датчик позволяет измерять концентрацию углекислого газа (CO₂) и температуру. Для его работы с FarmerBot API используется внешняя утилита `co2mond` и специальный Node.js скрипт-обертка.

**Предполагаемая структура директорий на сервере FarmerBot API (например, Raspberry Pi):**

*   FarmerBot API установлен в: `~/projects/farmerbot-api/`
*   Проект для датчика MT8057S будет создан в: `~/projects/co2_sensor_mt8057/`
    *   Утилита `co2mond`: `~/projects/co2_sensor_mt8057/co2mond_bin/co2mond`
    *   Node.js скрипт-обертка: `~/projects/co2_sensor_mt8057/read_mt8057.js`
    *   Директория для временных данных `co2mond`: `~/projects/co2_sensor_mt8057/co2mond_data/`

**Если ваша структура отличается, вам нужно будет соответствующим образом изменить пути, указанные в этой инструкции, и, возможно, пути по умолчанию в коде модуля `src/modules/sensor/mt8057_co2temp.js` внутри проекта FarmerBot API.**

## 1. Установка системных зависимостей для `co2mond`

Убедитесь, что на вашем сервере FarmerBot API (Raspberry Pi или Linux) установлены пакеты, необходимые для сборки утилиты `co2mond`:

```bash
sudo apt update
sudo apt install git cmake g++ pkg-config libhidapi-dev python3
```
*Примечание: `python3` может быть уже установлен или потребоваться как зависимость для `cmake` или других утилит.*

## 2. Сборка утилиты `co2mond`

Эти шаги выполняются от имени пользователя, под которым будет работать FarmerBot API (например, `farmerbot`, если вы следовали основной инструкции по установке API).

1.  **Создайте директорию для проекта датчика и перейдите в неё:**
    ```bash
    # Убедитесь, что вы находитесь под нужным пользователем (например, su - farmerbot)
    mkdir -p ~/projects/co2_sensor_mt8057
    cd ~/projects/co2_sensor_mt8057
    ```

2.  **Клонируйте репозиторий `co2mon` (содержит `co2mond`):**
    ```bash
    git clone https://github.com/dmage/co2mon.git
    cd co2mon
    ```

3.  **Соберите `co2mond`:**
    ```bash
    mkdir build
    cd build
    cmake ..
    make
    ```
    *Если во время `cmake ..` возникнут ошибки, связанные с отсутствием зависимостей, установите их и повторите команду.*

4.  **Скопируйте исполняемый файл `co2mond`** в заранее подготовленную директорию для бинарных файлов нашего проекта датчика:
    ```bash
    # Возвращаемся в ~/projects/co2_sensor_mt8057
    cd ../.. 
    mkdir -p co2mond_bin
    cp co2mon/build/co2mond/co2mond ./co2mond_bin/
    ```
    Проверьте, что файл существует: `ls -l ~/projects/co2_sensor_mt8057/co2mond_bin/co2mond`

## 3. Создание каталога для данных `co2mond`

Утилита `co2mond` создает временные файлы с данными. Создадим для них директорию:
```bash
mkdir -p ~/projects/co2_sensor_mt8057/co2mond_data
```

## 4. Создание Node.js скрипта-обертки (`read_mt8057.js`)

Этот скрипт будет запускаться модулем FarmerBot API для получения данных от `co2mond`.

1.  Находясь в директории `~/projects/co2_sensor_mt8057/`, создайте файл `read_mt8057.js`:
    ```bash
    nano read_mt8057.js
    ```

2.  **Вставьте в него следующий код:**
    ```javascript
    #!/usr/bin/env node

    const { spawn } = require('child_process');
    const fs = require('fs').promises;
    const path = require('path');
    const os = require('os');

    const DEFAULT_CO2MOND_PATH = path.join(os.homedir(), 'projects', 'co2_sensor_mt8057', 'co2mond_bin', 'co2mond');
    const DEFAULT_DATA_DIR = path.join(os.homedir(), 'projects', 'co2_sensor_mt8057', 'co2mond_data');
    const DEFAULT_TIMEOUT_SEC = 5;

    const CO2MOND_PATH = process.env.CO2MOND_EXECUTABLE_PATH || DEFAULT_CO2MOND_PATH;
    const DATA_DIR = process.env.CO2MOND_DATA_PATH || DEFAULT_DATA_DIR;
    const TIMEOUT_SEC = parseInt(process.env.CO2MOND_TIMEOUT_SECONDS, 10) || DEFAULT_TIMEOUT_SEC;

    async function ensureDirExists(dirPath) {
        try {
            await fs.access(dirPath);
        } catch (error) {
            if (error.code === 'ENOENT') {
                await fs.mkdir(dirPath, { recursive: true });
            } else {
                throw error;
            }
        }
    }

    async function readFileValue(filePath) {
        try {
            const content = await fs.readFile(filePath, 'utf8');
            return content.trim();
        } catch (error) {
            throw new Error(`Не удалось прочитать ${path.basename(filePath)}: ${error.message}`);
        }
    }

    async function readSensorDataOnce() {
        await ensureDirExists(DATA_DIR);

        const cntFile = path.join(DATA_DIR, 'CntR');
        const tempFile = path.join(DATA_DIR, 'Tamb');

        try {
            await fs.access(CO2MOND_PATH, fs.constants.X_OK);
        } catch (err) {
            throw new Error(`Исполняемый файл co2mond не найден или недоступен: ${CO2MOND_PATH}`);
        }

        const co2mondProcess = spawn(CO2MOND_PATH, ['-D', DATA_DIR], { stdio: 'ignore', detached: false });
        let processError = null;
        co2mondProcess.on('error', (err) => { processError = err; });

        await new Promise(resolve => setTimeout(resolve, TIMEOUT_SEC * 1000));

        if (co2mondProcess.pid && !co2mondProcess.killed) {
            try {
                process.kill(co2mondProcess.pid, 'SIGKILL');
            } catch (killError) { /* Игнорируем, если уже завершен */ }
        }
        
        await new Promise(resolve => setTimeout(resolve, 200)); // Пауза для записи файлов

        if (processError) {
            throw new Error(`Ошибка при работе co2mond: ${processError.message}`);
        }

        const co2Value = await readFileValue(cntFile);
        const tempValue = await readFileValue(tempFile);
        
        try { // Очистка файлов
            await fs.unlink(cntFile);
            await fs.unlink(tempFile);
        } catch(e) { /* Игнорируем ошибку, если файлы уже удалены */ }

        return {
            co2: parseFloat(co2Value),
            temperature: parseFloat(tempValue)
        };
    }

    if (require.main === module) {
        (async () => {
            try {
                const data = await readSensorDataOnce();
                console.log(JSON.stringify(data)); // Вывод JSON для API
                process.exit(0);
            } catch (err) {
                console.error(JSON.stringify({ error: err.message })); // Вывод ошибки в JSON
                process.exit(1);
            }
        })();
    }

    module.exports = { readSensorDataOnce };
    ```

3.  Сохраните файл (в `nano`: `Ctrl+O`, `Enter`, `Ctrl+X`).
4.  **Сделайте скрипт исполняемым:**
    ```bash
    chmod +x ~/projects/co2_sensor_mt8057/read_mt8057.js
    ```

## 5. Настройка доступа к USB (udev правило)

Чтобы FarmerBot API (запущенный от имени выделенного пользователя, например `farmerbot`) мог получить доступ к USB-датчику MT8057S, необходимо создать правило udev.

1.  **Подключите датчик MT8057S** к вашему Raspberry Pi / Linux.
2.  **Определите `idVendor` и `idProduct` вашего датчика:**
    ```bash
    lsusb
    ```
    В выводе найдите строку, соответствующую вашему датчику. Она может выглядеть так:
    `Bus 001 Device 00X: ID 10c4:ea60 Silicon Labs CP210x UART Bridge`
    В этом примере `10c4` — это `idVendor`, а `ea60` — `idProduct`. Запишите ваши значения.

3.  **Создайте файл правила udev:**
    ```bash
    sudo nano /etc/udev/rules.d/99-co2mond.rules
    ```
    Вставьте следующую строку, **заменив `XXXX` вашими значениями `idVendor` и `YYYY` вашим `idProduct`**:
    ```udev
    SUBSYSTEM=="usb", ATTRS{idVendor}=="XXXX", ATTRS{idProduct}=="YYYY", MODE="0666", GROUP="plugdev"
    ```
    *   `MODE="0666"` предоставляет права на чтение/запись всем пользователям.
    *   `GROUP="plugdev"` добавляет устройство в группу `plugdev`. Убедитесь, что пользователь, от имени которого работает FarmerBot API, состоит в группе `plugdev`. Если вы следовали основной инструкции по установке API, то пользователь уже должен быть в группе `dialout`. Группа `plugdev` обычно используется для монтируемых устройств, но для USB-устройств часто также подходит. Если `plugdev` не работает, можно попробовать группу `dialout`.
        ```bash
        # Добавить пользователя farmerbot в группу plugdev (если еще не там)
        sudo usermod -aG plugdev farmerbot 
        # Или в dialout (если plugdev не сработает)
        # sudo usermod -aG dialout farmerbot
        ```

4.  **Перезагрузите правила udev и примените их:**
    ```bash
    sudo udevadm control --reload-rules
    sudo udevadm trigger
    ```
    Может потребоваться перезагрузка системы (`sudo reboot`) или переподключение USB-датчика, чтобы изменения вступили в силу.

## 6. Подготовка модуля в FarmerBot API

Убедитесь, что у вас есть файл модуля `src/modules/sensor/mt8057_co2temp.js` в проекте FarmerBot API.

**Важно: Проверка путей в модуле `mt8057_co2temp.js`**

Откройте файл `~/projects/farmerbot-api/src/modules/sensor/mt8057_co2temp.js` и найдите секцию:
```javascript
// --- Конфигурация путей и таймаута ВНУТРИ МОДУЛЯ ---
// Пользователь FarmerBot API должен проверить и при необходимости обновить эти пути,
// если его структура директорий отличается.
const API_USER_HOME_DIR = os.homedir(); 
const SENSOR_PROJECT_BASE_PATH = path.join(API_USER_HOME_DIR, 'projects', 'co2_sensor_mt8057');

const DEFAULT_MODULE_SCRIPT_PATH = path.join(SENSOR_PROJECT_BASE_PATH, 'read_mt8057.js');
const DEFAULT_MODULE_CO2MOND_PATH = path.join(SENSOR_PROJECT_BASE_PATH, 'co2mond_bin', 'co2mond');
const DEFAULT_MODULE_CO2MOND_DATA_DIR = path.join(SENSOR_PROJECT_BASE_PATH, 'co2mond_data');
// ---
```
*   `os.homedir()` вернет домашнюю директорию пользователя, от имени которого запущен FarmerBot API (например, `/home/farmerbot`).
*   Убедитесь, что `SENSOR_PROJECT_BASE_PATH` указывает на правильную директорию, где вы создали проект для датчика (`~/projects/co2_sensor_mt8057`). Если вы следовали этой инструкции, пути должны быть корректны.
*   Если вы изменили структуру папок (например, `co2mond_bin` или `co2mond_data` называются иначе или находятся в другом месте относительно `SENSOR_PROJECT_BASE_PATH`), скорректируйте `DEFAULT_MODULE_...` пути.

**Перезапустите FarmerBot API** после любых изменений в коде модуля.

## 7. Добавление датчика в FarmerBot API через веб-интерфейс

1.  **Откройте веб-интерфейс FarmerBot.**
2.  Перейдите в раздел "Устройства" и нажмите "Добавить устройство".
3.  **Заполните поля:**
    *   **Тип (`type`):** `sensor`
    *   **Имя (`name`):** Придумайте понятное имя, например, "Датчик CO2/Темп. Теплица-1"
    *   **Расположение (`location`):** Укажите, где он установлен.
    *   **Модуль (`module`):** Выберите `mt8057_co2temp` из списка.
    *   **Тип интерфейса (`interface_type`):** Выберите `Other`.
    *   **Конфигурация интерфейса (`interface_config`):**
        *   **Вариант 1 (Использовать пути по умолчанию из модуля):**
            Поле "Пользовательская конфигурация" (которое соответствует `custom_config` для типа `Other`) можно не менять.
        *   **Вариант 2 (Переопределить пути для этого конкретного датчика):**
            Если вы хотите использовать пути, отличные от тех, что указаны в коде модуля `mt8057_co2temp.js`, в поле "Пользовательская конфигурация" введите JSON следующего вида:
            ```json
            {
              "custom_config": {
                "scriptPath": "/полный/путь/к/вашему/read_mt8057.js",
                "co2mondPath": "/полный/путь/к/вашему/co2mond_bin/co2mond",
                "co2mondDataDir": "/полный/путь/к/вашему/co2mond_data",
                "timeoutSeconds": 12
              }
            }
            ```
            *Замените пути на ваши реальные абсолютные пути.* `timeoutSeconds` (опционально) – общий таймаут на выполнение скрипта `read_mt8057.js` со стороны FarmerBot API.

4.  **Сохраните устройство.**
5.  **Активируйте устройство** на странице списка устройств.

## 8. Проверка работы

*   Перейдите на страницу деталей созданного датчика.
*   Нажмите кнопку "Обновить статус" или выполните команду `getStatus` через секцию "Тестирование команд". В статусе должно быть `is_available: true`.
*   Выполните команду `getData`. Через несколько секунд данные CO₂ и температуры должны появиться в "Актуальном статусе" и записаться в историю операций.
*   Проверьте логи FarmerBot API (`farmerbot-api/logs/combined-YYYY-MM-DD.log`) на наличие сообщений от модуля `[MT8057S]` для отладки в случае проблем.

Если все настроено правильно, датчик должен успешно передавать данные в систему FarmerBot API.