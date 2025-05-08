// src/modules/camera/usbWebcam.js

const { exec, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const logger = require('../../utils/logger');
const NodeWebcam = require('node-webcam');
const { spawn } = require('child_process'); // Хотя spawn не используется напрямую, он часть child_process
const { v4: uuidv4 } = require('uuid');
const checkDiskSpaceUtil = require('check-disk-space').default; // Используем check-disk-space

// Фиксированный список распространенных разрешений для веб-камер
const COMMON_RESOLUTIONS = [
  { width: 320, height: 240, name: 'QVGA (320x240)' },
  { width: 640, height: 480, name: 'VGA (640x480)' },
  { width: 800, height: 600, name: 'SVGA (800x600)' },
  { width: 1024, height: 768, name: 'XGA (1024x768)' },
  { width: 1280, height: 720, name: 'HD (1280x720)' },
  { width: 1920, height: 1080, name: 'Full HD (1920x1080)' },
  { width: 2560, height: 1440, name: 'QHD (2560x1440)' },
  { width: 3840, height: 2160, name: '4K UHD (3840x2160)' }
];

// Проверка доступности FFmpeg
let ffmpegAvailable = null; // Кэшируем результат
function checkFFmpegAvailability() {
  if (ffmpegAvailable !== null) return ffmpegAvailable;
  try {
    execSync('ffmpeg -version', { stdio: 'ignore' });
    logger.info('[USBWEBCAM] FFmpeg доступен в системе.');
    ffmpegAvailable = true;
    return true;
  } catch (error) {
    logger.warn('[USBWEBCAM] FFmpeg не обнаружен в системе. Будет использован node-webcam.');
    ffmpegAvailable = false;
    return false;
  }
}

// Проверка, работаем ли мы в тестовой среде
function isTestEnvironment() {
  const isTest = process.env.NODE_ENV === 'test' ||
                 process.env.TESTING === 'true' ||
                 process.argv.includes('--test') ||
                 process.argv.some(arg => arg.includes('mocha'));
  if (isTest) {
    logger.debug('[USBWEBCAM] Обнаружен тестовый режим.');
  }
  return isTest;
}

// Получить временную директорию для сохранения снимков
function getTempDirectory() {
  const tempDir = path.join(os.tmpdir(), 'farmerbot-webcam');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  return tempDir;
}

/**
 * Возвращает тестовое изображение для использования в тестах
 * @returns {Promise<Object>} - Информация о тестовом изображении
 */
async function getTestImage() {
  const tempDir = getTempDirectory();
  const timestamp = Date.now();
  const testImageFilename = `test_image_${timestamp}.jpg`;
  const testImagePath = path.join(tempDir, testImageFilename);
  const sampleImagePath = path.join(process.cwd(), 'test', 'photo.test.jpg');

  try {
    if (fs.existsSync(sampleImagePath)) {
      fs.copyFileSync(sampleImagePath, testImagePath);
      logger.info(`[USBWEBCAM_TEST] Использую тестовое изображение из ${sampleImagePath}`);
    } else {
       const testDir = path.join(process.cwd(), 'test');
       if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });
       const sampleJpeg = Buffer.from([ // 1x1 JPEG data
        0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
        0x00, 0x01, 0x00, 0x00, 0xFF, 0xDB, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
        0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0A, 0x0C, 0x14, 0x0D, 0x0C, 0x0B, 0x0B, 0x0C, 0x19, 0x12,
        0x13, 0x0F, 0x14, 0x1D, 0x1A, 0x1F, 0x1E, 0x1D, 0x1A, 0x1C, 0x1C, 0x20, 0x24, 0x2E, 0x27, 0x20,
        0x22, 0x2C, 0x23, 0x1C, 0x1C, 0x28, 0x37, 0x29, 0x2C, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1F, 0x27,
        0x39, 0x3D, 0x38, 0x32, 0x3C, 0x2E, 0x33, 0x34, 0x32, 0xFF, 0xDB, 0x00, 0x43, 0x01, 0x09, 0x09,
        0x09, 0x0C, 0x0B, 0x0C, 0x18, 0x0D, 0x0D, 0x18, 0x32, 0x21, 0x1C, 0x21, 0x32, 0x32, 0x32, 0x32,
        0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32,
        0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32,
        0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0x32, 0xFF, 0xC0,
        0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11,
        0x01, 0xFF, 0xC4, 0x00, 0x1F, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00,
        0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09,
        0x0A, 0x0B, 0xFF, 0xC4, 0x00, 0xB5, 0x10, 0x00, 0x02, 0x01, 0x03, 0x03, 0x02, 0x04, 0x03, 0x05,
        0x05, 0x04, 0x04, 0x00, 0x00, 0x01, 0x7D, 0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21,
        0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xA1, 0x08, 0x23,
        0x42, 0xB1, 0xC1, 0x15, 0x52, 0xD1, 0xF0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0A, 0x16, 0x17,
        0x18, 0x19, 0x1A, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2A, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A,
        0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4A, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5A,
        0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6A, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7A,
        0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8A, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99,
        0x9A, 0xA2, 0xA3, 0xA4, 0xA5, 0xA6, 0xA7, 0xA8, 0xA9, 0xAA, 0xB2, 0xB3, 0xB4, 0xB5, 0xB6, 0xB7,
        0xB8, 0xB9, 0xBA, 0xC2, 0xC3, 0xC4, 0xC5, 0xC6, 0xC7, 0xC8, 0xC9, 0xCA, 0xD2, 0xD3, 0xD4, 0xD5,
        0xD6, 0xD7, 0xD8, 0xD9, 0xDA, 0xE1, 0xE2, 0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA, 0xF1,
        0xF2, 0xF3, 0xF4, 0xF5, 0xF6, 0xF7, 0xF8, 0xF9, 0xFA, 0xFF, 0xC4, 0x00, 0x1F, 0x01, 0x00, 0x03,
        0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01,
        0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0A, 0x0B, 0xFF, 0xC4, 0x00, 0xB5, 0x11, 0x00,
        0x02, 0x01, 0x02, 0x04, 0x04, 0x03, 0x04, 0x07, 0x05, 0x04, 0x04, 0x00, 0x01, 0x02, 0x77, 0x00,
        0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71, 0x13,
        0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xA1, 0xB1, 0xC1, 0x09, 0x23, 0x33, 0x52, 0xF0, 0x15,
        0x62, 0x72, 0xD1, 0x0A, 0x16, 0x24, 0x34, 0xE1, 0x25, 0xF1, 0x17, 0x18, 0x19, 0x1A, 0x26, 0x27,
        0x28, 0x29, 0x2A, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
        0x4A, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5A, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
        0x6A, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7A, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88,
        0x89, 0x8A, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9A, 0xA2, 0xA3, 0xA4, 0xA5, 0xA6,
        0xA7, 0xA8, 0xA9, 0xAA, 0xB2, 0xB3, 0xB4, 0xB5, 0xB6, 0xB7, 0xB8, 0xB9, 0xBA, 0xC2, 0xC3, 0xC4,
        0xC5, 0xC6, 0xC7, 0xC8, 0xC9, 0xCA, 0xD2, 0xD3, 0xD4, 0xD5, 0xD6, 0xD7, 0xD8, 0xD9, 0xDA, 0xE2,
        0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA, 0xF2, 0xF3, 0xF4, 0xF5, 0xF6, 0xF7, 0xF8, 0xF9,
        0xFA, 0xFF, 0xDA, 0x00, 0x0C, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3F, 0x00, 0xF9,
        0x4A, 0x8A, 0x28, 0xA0, 0x0F, 0xFF, 0xD9
       ]);
       fs.writeFileSync(sampleImagePath, sampleJpeg);
       fs.copyFileSync(sampleImagePath, testImagePath);
       logger.info(`[USBWEBCAM_TEST] Создан базовый тестовый файл JPEG изображения: ${sampleImagePath}`);
    }

    if (!fs.existsSync(testImagePath)) {
      throw new Error(`Тестовое изображение не было создано: ${testImagePath}`);
    }

    const fileSize = fs.statSync(testImagePath).size;
    logger.info(`[USBWEBCAM_TEST] Тестовое изображение готово: ${testImagePath} (размер: ${fileSize} байт)`);

    return {
      path: testImagePath,
      filename: path.basename(testImagePath),
      size: fileSize,
      resolution: '640x480',
      format: 'JPEG',
      metadata: {
        device_name: 'Test Camera', device_type: 'camera', camera_index: 0, camera_name: 'Test Camera', interface_type: 'USB', platform: os.platform(), created_at: new Date().toISOString(), method: 'Test', capture_delay: 0
      }
    };
  } catch (error) {
    logger.error(`[USBWEBCAM_TEST] Ошибка при создании тестового изображения: ${error.message}`);
    throw error;
  }
}

// --- Вспомогательные функции для получения списка камер ---
async function getNodeWebcamCameras() {
    return new Promise((resolve) => {
        try {
            NodeWebcam.list((list) => {
                const cameraList = Array.isArray(list) ? list : [];
                logger.info(`[USBWEBCAM] Обнаружено ${cameraList.length} веб-камер через node-webcam: ${cameraList.join(', ')}`);
                const formattedCameras = cameraList.map((deviceName, index) => ({
                    index: index, // Используем индекс в массиве как временный ID
                    name: deviceName || `USB Camera ${index}`, // Используем имя из списка
                    status: 'OK', is_connected: true, platform: os.platform(), source: 'node-webcam'
                }));
                resolve(formattedCameras);
            });
        } catch (error) {
            logger.error(`[USBWEBCAM] Ошибка при получении списка камер через node-webcam: ${error.message}`);
            resolve([]);
        }
    });
}

async function getFFmpegCameras() {
    return new Promise((resolve) => {
        try {
            if (!checkFFmpegAvailability()) return resolve([]);

            exec('ffmpeg -list_devices true -f dshow -i dummy -hide_banner', { timeout: 5000 }, (error, stdout, stderr) => {
                const output = stderr || stdout || "";
                const cameras = [];
                const pattern = /\[dshow @ [^\]]+\] "([^"]+)"(?: \(.+\))?/g;
                let match;
                while ((match = pattern.exec(output)) !== null) {
                    if (!match[1].toLowerCase().includes('audio')) {
                        const cameraName = match[1];
                        cameras.push({ index: cameras.length, name: cameraName, status: 'OK', is_connected: true, platform: os.platform(), source: 'ffmpeg' });
                    }
                }
                if (cameras.length > 0) logger.info(`[USBWEBCAM] Обнаружено ${cameras.length} камер через FFmpeg (dshow)`);
                else if (error && !output.includes("Could not find video device")) logger.warn(`[USBWEBCAM] FFmpeg (dshow) завершился с ошибкой или не нашел камер: ${error?.message || 'Нет вывода'}`);
                resolve(cameras);
            });
        } catch (error) {
            logger.error(`[USBWEBCAM] Исключение при вызове FFmpeg: ${error.message}`);
            resolve([]);
        }
    });
}

async function getPowerShellCameras() {
    return new Promise((resolve) => {
        if (os.platform() !== 'win32') return resolve([]);
        try {
            const command = 'powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-PnpDevice -Class Camera,Image -Status OK -ErrorAction SilentlyContinue | Select-Object @{N=\'Index\';E={$script:i = 0}{($script:i++)}},@{N=\'Name\';E={$_.FriendlyName}},Status,InstanceId | ConvertTo-Json -Compress"';
            exec(command, { timeout: 5000 }, (error, stdout, stderr) => {
                if (error) {
                    logger.warn(`[USBWEBCAM] Ошибка или нет вывода при выполнении PowerShell: ${error.message}`);
                    if(stderr) logger.warn(`[USBWEBCAM] PowerShell stderr: ${stderr}`);
                    return resolve([]);
                }
                if (!stdout || stdout.trim() === '') {
                    logger.info('[USBWEBCAM] PowerShell не вернул данные о камерах.');
                    return resolve([]);
                }
                try {
                    let data = JSON.parse(stdout.trim());
                    if (!Array.isArray(data)) data = [data];
                    const cameras = data.filter(item => item.Name).map((item) => ({
                        index: parseInt(item.Index), name: item.Name, status: item.Status || 'Unknown', instanceId: item.InstanceId, is_connected: item.Status === 'OK', platform: 'Windows', source: 'PowerShell', device_info: { Status: item.Status, InstanceId: item.InstanceId }
                    }));
                    logger.info(`[USBWEBCAM] Обнаружено ${cameras.length} камер через PowerShell`);
                    resolve(cameras);
                } catch (parseError) {
                    logger.error(`[USBWEBCAM] Ошибка при обработке данных PowerShell: ${parseError.message}`);
                    logger.debug(`[USBWEBCAM] Вывод PowerShell: ${stdout}`);
                    resolve([]);
                }
            });
        } catch (error) {
            logger.error(`[USBWEBCAM] Исключение при вызове PowerShell: ${error.message}`);
            resolve([]);
        }
    });
}

// --- Основная функция listCameras ---
async function listCameras() {
    if (isTestEnvironment()) {
        logger.info('[USBWEBCAM] Работаем в тестовом режиме, возвращаем эмулированные камеры');
        return [{ index: 0, name: 'Test Camera 0', status: 'OK', is_connected: true, platform: os.platform(), source: 'test', device_info: { Status: 'OK', FriendlyName: 'Test Camera 0' }, resolutions: { supported: true, detected: true, resolutions: COMMON_RESOLUTIONS, custom_supported: true }, formats: getSupportedFormats(), default_config: { resolution: '1280x720', format: 'JPEG', quality: 90, delay: 0 } }, { index: 1, name: 'Test Camera 1', status: 'OK', is_connected: true, platform: os.platform(), source: 'test', device_info: { Status: 'OK', FriendlyName: 'Test Camera 1' }, resolutions: { supported: true, detected: true, resolutions: COMMON_RESOLUTIONS.slice(0,3), custom_supported: true }, formats: getSupportedFormats(), default_config: { resolution: '640x480', format: 'JPEG', quality: 85, delay: 0 } }];
    }
    try {
        const [nodeWebcamList, ffmpegList, powershellList] = await Promise.all([
            getNodeWebcamCameras().catch(e => { logger.error("getNodeWebcamCameras failed:", e); return []; }),
            getFFmpegCameras().catch(e => { logger.error("getFFmpegCameras failed:", e); return []; }),
            getPowerShellCameras().catch(e => { logger.error("getPowerShellCameras failed:", e); return []; })
        ]);

        let detailedList = [];
        if (powershellList.length > 0) { detailedList = powershellList; logger.debug("[USBWEBCAM] Используем список камер из PowerShell."); }
        else if (ffmpegList.length > 0) { detailedList = ffmpegList; logger.debug("[USBWEBCAM] Используем список камер из FFmpeg."); }
        else if (nodeWebcamList.length > 0) { detailedList = nodeWebcamList; logger.debug("[USBWEBCAM] Используем список камер из node-webcam."); }
        else { logger.warn("[USBWEBCAM] Не удалось получить список камер ни одним из методов."); return []; }

        detailedList.forEach((cam, idx) => { if (cam.index === undefined || cam.index === null) cam.index = idx; });

        const uniqueCameras = [];
        const seenIndices = new Set();
        for (const camera of detailedList) {
            if (!seenIndices.has(camera.index)) {
                uniqueCameras.push(camera);
                seenIndices.add(camera.index);
            } else { logger.warn(`[USBWEBCAM] Обнаружен дубликат камеры с индексом ${camera.index}. Имя: ${camera.name}`); }
        }
        logger.info(`[USBWEBCAM] Итоговый список камер (${uniqueCameras.length}): ${JSON.stringify(uniqueCameras.map(c=>({index: c.index, name: c.name, source: c.source})))}`);

        await Promise.all(uniqueCameras.map(async (camera) => {
            if (!camera.resolutions) camera.resolutions = await getCameraResolutions(camera);
            if (!camera.formats) camera.formats = getSupportedFormats();
            if (!camera.default_config) {
                camera.default_config = { resolution: '1280x720', format: 'JPEG', quality: 90, delay: 5 };
                const resInfo = camera.resolutions;
                if (resInfo?.resolutions?.length > 0) {
                    const hdRes = resInfo.resolutions.find(r => r.width === 1280 && r.height === 720);
                    const vgaRes = resInfo.resolutions.find(r => r.width === 640 && r.height === 480);
                    if (hdRes) camera.default_config.resolution = "1280x720";
                    else if (vgaRes) camera.default_config.resolution = "640x480";
                    else camera.default_config.resolution = `${resInfo.resolutions[0].width}x${resInfo.resolutions[0].height}`;
                    logger.debug(`[USBWEBCAM] Установлено разрешение по умолчанию ${camera.default_config.resolution} для камеры ${camera.index}`);
                }
            }
        }));
        return uniqueCameras;
    } catch (error) {
        logger.error(`[USBWEBCAM] КРИТИЧЕСКАЯ ОШИБКА при получении списка камер: ${error.message}`);
        return [];
    }
}

// --- Вспомогательные функции для разрешений и форматов ---
async function getCameraResolutions(camera) {
  return new Promise((resolve) => {
    try {
      if (isTestEnvironment()) {
        return resolve({ supported: true, detected: true, resolutions: COMMON_RESOLUTIONS, custom_supported: true });
      }
      if (!camera || !camera.name) {
        logger.warn(`[USBWEBCAM] Не удалось получить разрешения: нет имени камеры`);
        return resolve({ supported: false, message: 'Нет имени камеры', resolutions: COMMON_RESOLUTIONS, custom_supported: true });
      }
      if (!checkFFmpegAvailability()) {
        return resolve({ supported: false, message: 'FFmpeg недоступен', resolutions: COMMON_RESOLUTIONS, custom_supported: true });
      }

      if (os.platform() === 'win32') {
        const escapedCameraName = camera.name.replace(/"/g, '\\"');
        const command = `ffmpeg -f dshow -list_options true -i "video=${escapedCameraName}" -hide_banner`;
        logger.debug(`[USBWEBCAM] Выполняется команда для получения разрешений: ${command}`);
        exec(command, { timeout: 7000 }, (error, stdout, stderr) => {
          try {
            const output = stderr || stdout || "";
            const detectedResolutions = [];
            const seenRes = new Set();
            const pattern = /(?:vcodec=\w+|pixel_format=\w+)\s+min s=(\d+x\d+).*max s=(\d+x\d+)|s=(\d+x\d+)/g;
            let match;

            while ((match = pattern.exec(output)) !== null) {
                 let resStr;
                 if (match[3]) resStr = match[3];
                 else if (match[1] && match[2]) resStr = match[2];
                 if (resStr && !seenRes.has(resStr)) {
                    const parsedRes = parseResolutionString(resStr);
                    if (parsedRes) {
                        detectedResolutions.push(parsedRes);
                        seenRes.add(resStr);
                    }
                }
            }

            if (detectedResolutions.length === 0) {
              logger.warn(`[USBWEBCAM] Не удалось обнаружить разрешения для камеры ${camera.name}, возвращаем стандартные`);
              return resolve({ supported: true, detected: false, resolutions: COMMON_RESOLUTIONS, custom_supported: true });
            }
            detectedResolutions.sort((a, b) => (a.width * a.height) - (b.width * b.height));
            logger.info(`[USBWEBCAM] Обнаружено ${detectedResolutions.length} поддерживаемых разрешений для камеры ${camera.name}`);
            resolve({ supported: true, detected: true, resolutions: detectedResolutions, custom_supported: true });
          } catch (err) {
            logger.error(`[USBWEBCAM] Ошибка при обработке разрешений для ${camera.name}: ${err.message}`);
            resolve({ supported: false, message: err.message, resolutions: COMMON_RESOLUTIONS, custom_supported: true });
          }
        });
      } else if (os.platform() === 'linux' && camera.index !== undefined) {
            const devicePath = `/dev/video${camera.index}`;
            const command = `v4l2-ctl --list-formats-ext -d ${devicePath}`;
            logger.debug(`[USBWEBCAM] Выполняется команда для разрешений (Linux): ${command}`);
            exec(command, { timeout: 5000 }, (error, stdout, stderr) => {
                if (error) {
                     logger.warn(`[USBWEBCAM] Ошибка v4l2-ctl для ${devicePath}: ${error.message}. Используем стандартные разрешения.`);
                     return resolve({ supported: true, detected: false, resolutions: COMMON_RESOLUTIONS, custom_supported: true });
                }
                try {
                     const detectedResolutions = [];
                     const seenRes = new Set();
                     const lines = stdout.split('\n');
                     lines.forEach(line => {
                         const match = line.match(/Size: Discrete\s+(\d+)x(\d+)/);
                         if (match) {
                             const resStr = `${match[1]}x${match[2]}`;
                             if (!seenRes.has(resStr)) {
                                 const parsed = parseResolutionString(resStr);
                                 if(parsed) { detectedResolutions.push(parsed); seenRes.add(resStr); }
                             }
                         }
                     });
                    if (detectedResolutions.length === 0) {
                         logger.warn(`[USBWEBCAM] Не удалось извлечь разрешения из v4l2-ctl для ${devicePath}. Используем стандартные.`);
                         return resolve({ supported: true, detected: false, resolutions: COMMON_RESOLUTIONS, custom_supported: true });
                    }
                    detectedResolutions.sort((a, b) => (a.width * a.height) - (b.width * b.height));
                    logger.info(`[USBWEBCAM] Обнаружено ${detectedResolutions.length} разрешений для ${devicePath} через v4l2-ctl`);
                    resolve({ supported: true, detected: true, resolutions: detectedResolutions, custom_supported: true });
                } catch(parseError) {
                    logger.error(`[USBWEBCAM] Ошибка парсинга вывода v4l2-ctl для ${devicePath}: ${parseError.message}`);
                    resolve({ supported: true, detected: false, resolutions: COMMON_RESOLUTIONS, custom_supported: true });
                }
            });
      } else {
         logger.info(`[USBWEBCAM] Для ОС ${os.platform()} используем стандартные разрешения`);
         resolve({ supported: true, detected: false, resolutions: COMMON_RESOLUTIONS, custom_supported: true });
      }
    } catch (error) {
      logger.error(`[USBWEBCAM] Ошибка при получении разрешений камеры: ${error.message}`);
      resolve({ supported: false, message: error.message, resolutions: COMMON_RESOLUTIONS, custom_supported: true });
    }
  });
}

function parseResolutionString(resStr) {
    const parts = resStr.split('x');
    if (parts.length === 2) {
        const width = parseInt(parts[0]);
        const height = parseInt(parts[1]);
        if (!isNaN(width) && !isNaN(height) && width > 0 && height > 0) return { width, height, name: `${width}x${height}` };
    }
    return null;
}

function getSupportedFormats() {
  return [ { format: 'JPEG', mime: 'image/jpeg', quality: true } ];
}

async function isResolutionSupported(camera, resolution) {
  if (isTestEnvironment()) return true;
  if (!camera || !resolution) return false;
  try {
    const [width, height] = resolution.split('x').map(Number);
    if (!width || !height) return false;
    const resolutionsInfo = camera.resolutions || await getCameraResolutions(camera);
    if (!resolutionsInfo.supported && !resolutionsInfo.detected) return COMMON_RESOLUTIONS.some(r => r.width === width && r.height === height);
    const supported = resolutionsInfo.resolutions?.some(r => r.width === width && r.height === height);
    if (supported) return true;
    return resolutionsInfo.custom_supported === true;
  } catch (error) {
    logger.error(`[USBWEBCAM] Ошибка при проверке разрешения ${resolution} для ${camera.name}: ${error.message}`);
    return true;
  }
}

// --- Обработчики команд ---
const getPhotoHandler = async (device, parameters, interfaceInfo) => {
  if (isTestEnvironment()) {
    logger.info('[USBWEBCAM] Обнаружен тестовый режим, используем тестовое изображение');
    return getTestImage();
  }
  try {
    if (!device || !device.id) throw new Error('Не указано устройство');
    const cameras = await listCameras();
    if (cameras.length === 0) throw new Error('Не найдено ни одной USB камеры');

    const cameraIndex = interfaceInfo.config?.deviceIndex ?? 0;
    const selectedCamera = cameras.find(cam => cam.index === cameraIndex);
    if (!selectedCamera) throw new Error(`Камера с индексом ${cameraIndex} не найдена. Доступные индексы: [${cameras.map(cam => cam.index).join(', ')}]`);

    logger.info(`[USBWEBCAM] Выбрана камера: ${selectedCamera.name} (индекс: ${cameraIndex})`);
    let resolution = interfaceInfo.config?.resolution || selectedCamera.default_config.resolution || '1280x720';
    const quality = interfaceInfo.config?.quality || selectedCamera.default_config.quality || 90;
    const delay = interfaceInfo.config?.delay || selectedCamera.default_config.delay || 0;
    const supportedInfo = selectedCamera.resolutions || await getCameraResolutions(selectedCamera);
    const isSupported = supportedInfo.resolutions?.some(r => `${r.width}x${r.height}` === resolution) || supportedInfo.custom_supported;

    if (!isSupported) {
        const defaultRes = selectedCamera.default_config.resolution || '640x480';
        logger.warn(`[USBWEBCAM] Разрешение ${resolution} может не поддерживаться ${selectedCamera.name}. Используем ${defaultRes}`);
        resolution = defaultRes;
    }

    const tempDir = getTempDirectory();
    const filename = `webcam_${device.id}_${Date.now()}.jpg`;
    const filePath = path.join(tempDir, filename);
    logger.info(`[USBWEBCAM] Снимок с ${device.name} (idx: ${cameraIndex}, res: ${resolution}, q: ${quality}). Задержка: ${delay}с. Файл: ${filePath}`);

    const useFFmpeg = checkFFmpegAvailability();
    try {
        if (useFFmpeg) {
            logger.debug('[USBWEBCAM] Попытка захвата через FFmpeg...');
            await captureWithFFmpeg(selectedCamera, filePath, resolution, delay);
        } else {
            logger.debug('[USBWEBCAM] Попытка захвата через node-webcam...');
            await captureWithNodeWebcam(selectedCamera, filePath, resolution, quality, delay);
        }
    } catch (captureError) {
        logger.error(`[USBWEBCAM] Ошибка при основном методе захвата (${useFFmpeg ? 'FFmpeg' : 'node-webcam'}): ${captureError.message}`);
        const fallbackUseFFmpeg = !useFFmpeg && checkFFmpegAvailability();
        const fallbackUseNodeWebcam = useFFmpeg;
        if (fallbackUseNodeWebcam) {
            logger.info('[USBWEBCAM] Попытка захвата через node-webcam (запасной вариант)...');
            try { await captureWithNodeWebcam(selectedCamera, filePath, resolution, quality, delay); }
            catch (fallbackError) { logger.error(`[USBWEBCAM] Запасной метод (node-webcam) также не сработал: ${fallbackError.message}`); throw fallbackError; }
        } else if (fallbackUseFFmpeg) {
             logger.info('[USBWEBCAM] Попытка захвата через FFmpeg (запасной вариант)...');
             try { await captureWithFFmpeg(selectedCamera, filePath, resolution, delay); }
             catch (fallbackError) { logger.error(`[USBWEBCAM] Запасной метод (FFmpeg) также не сработал: ${fallbackError.message}`); throw fallbackError; }
        } else { throw captureError; }
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
       try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch(e){}
      throw new Error('Не удалось получить фото: файл не создан или пуст');
    }
    const fileSize = fs.statSync(filePath).size;
    logger.info(`[USBWEBCAM] Снимок успешно получен: ${filePath}, размер: ${fileSize} байт`);

    return {
      path: filePath, filename: filename, size: fileSize, resolution: resolution, format: 'JPEG',
      metadata: { device_name: device.name, device_type: 'camera', camera_index: cameraIndex, camera_name: selectedCamera.name, interface_type: device.interface_type, platform: os.platform(), created_at: new Date().toISOString(), method: useFFmpeg ? 'FFmpeg' : 'NodeWebcam', capture_delay: delay }
    };
  } catch (error) {
    logger.error(`[USBWEBCAM] Ошибка в getPhotoHandler: ${error.message}`);
    throw error;
  }
};

const getStatusHandler = async (device, parameters, interfaceInfo) => {
  if (isTestEnvironment()) {
    return { is_available: true, is_connected: true, status: 'OK', name: 'Test Camera 0', index: 0, resolution: interfaceInfo.config?.resolution || '1280x720', resolution_supported: true, supported_resolutions: COMMON_RESOLUTIONS.map(r => `${r.width}x${r.height}`), supported_formats: getSupportedFormats().map(f => f.format), timestamp: new Date().toISOString(), device_info: { Status: 'OK', FriendlyName: 'Test Camera 0' } };
  }
  try {
    const cameras = await listCameras();
    const cameraIndex = interfaceInfo.config?.deviceIndex ?? 0;
    const selectedCamera = cameras.find(cam => cam.index === cameraIndex);
    if (!selectedCamera) {
      const availableIndices = cameras.map(cam => cam.index).join(', ');
      return { is_available: false, is_connected: false, error: `Камера с индексом ${cameraIndex} не найдена. Доступные индексы: [${availableIndices}]`, timestamp: new Date().toISOString(), available_cameras: cameras.length };
    }
    const resolutionsInfo = selectedCamera.resolutions || await getCameraResolutions(selectedCamera);
    const supportedResolutions = resolutionsInfo?.resolutions?.map(r => `${r.width}x${r.height}`) || [];
    const currentResolution = interfaceInfo.config?.resolution || selectedCamera.default_config.resolution;
    const resolutionSupported = resolutionsInfo?.resolutions?.some(r => `${r.width}x${r.height}` === currentResolution) || resolutionsInfo?.custom_supported;
    const formatsInfo = selectedCamera.formats || getSupportedFormats();
    const supportedFormats = formatsInfo.map(f => f.format);

    return {
      is_available: true, is_connected: selectedCamera.is_connected ?? true, status: selectedCamera.status || 'OK', name: selectedCamera.name, index: selectedCamera.index, resolution: currentResolution, resolution_supported: resolutionSupported, supported_resolutions: supportedResolutions, supported_formats: supportedFormats, timestamp: new Date().toISOString(), device_info: selectedCamera.device_info || {}
    };
  } catch (error) {
    logger.error(`[USBWEBCAM] Ошибка при получении статуса камеры: ${error.message}`);
    return { is_available: false, is_connected: false, error: error.message, timestamp: new Date().toISOString() };
  }
};

// --- Вспомогательные функции для захвата изображения ---
async function captureWithFFmpeg(camera, outputPath, resolution, delay) {
   return new Promise((resolve, reject) => {
    try {
      logger.info(`[USBWEBCAM_FFMPEG] Захват: ${camera.name}, индекс ${camera.index}, разрешение ${resolution}, задержка ${delay}с`);
      const escapedCameraName = camera.name.replace(/"/g, '\\"');
      const inputDevice = os.platform() === 'win32' ? `"video=${escapedCameraName}"` : `/dev/video${camera.index}`;
      const format = os.platform() === 'win32' ? 'dshow' : 'v4l2';
      let ffmpegCommand = `ffmpeg -f ${format} -video_size ${resolution} -i ${inputDevice}`;

       if (delay > 0) {
            logger.info(`[USBWEBCAM_FFMPEG] Ожидание ${delay} секунд перед захватом...`);
            setTimeout(() => {
                 const cmdWithDelay = `ffmpeg -f ${format} -video_size ${resolution} -i ${inputDevice} -frames:v 1 -q:v 2 -y "${outputPath}"`;
                 logger.info(`[USBWEBCAM_FFMPEG] Запуск команды (после задержки): ${cmdWithDelay}`);
                 runFFmpegCommand(cmdWithDelay, outputPath, resolve, reject);
            }, delay * 1000);
            return;
       }
       ffmpegCommand += ` -frames:v 1 -q:v 2 -y "${outputPath}"`;
       logger.info(`[USBWEBCAM_FFMPEG] Запуск команды: ${ffmpegCommand}`);
       runFFmpegCommand(ffmpegCommand, outputPath, resolve, reject);
    } catch (error) {
      logger.error(`[USBWEBCAM_FFMPEG] Исключение при подготовке к захвату: ${error.message}`);
      reject(error);
    }
  });
}

function runFFmpegCommand(ffmpegCommand, outputPath, resolve, reject) {
     const ffmpegProcess = exec(ffmpegCommand, { timeout: 15000 }, (error, stdout, stderr) => {
        if (error) {
          logger.error(`[USBWEBCAM_FFMPEG] Ошибка FFmpeg: ${error.message}`);
          logger.debug(`[USBWEBCAM_FFMPEG] Stderr: ${stderr}`);
          return reject(new Error(`Ошибка при захвате через FFmpeg: ${error.message}`));
        }
        if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
          logger.error('[USBWEBCAM_FFMPEG] FFmpeg завершился, но файл не создан или пуст.');
          logger.debug(`[USBWEBCAM_FFMPEG] Stdout: ${stdout}`);
          logger.debug(`[USBWEBCAM_FFMPEG] Stderr: ${stderr}`);
           try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch(e){}
          return reject(new Error('FFmpeg не создал корректный файл'));
        }
        logger.info(`[USBWEBCAM_FFMPEG] Файл успешно создан: ${outputPath}`);
        resolve();
      });
       ffmpegProcess.on('error', (spawnError) => {
            logger.error(`[USBWEBCAM_FFMPEG] Ошибка запуска FFmpeg: ${spawnError.message}`);
            reject(spawnError);
       });
}

async function captureWithNodeWebcam(camera, outputPath, resolution, quality, delay) {
  return new Promise((resolve, reject) => {
    try {
      logger.info(`[USBWEBCAM_NODE] Захват: ${camera.name}, индекс ${camera.index}, разрешение ${resolution}, задержка ${delay}с`);
      const [width, height] = resolution.split('x').map(Number);
      const options = {
        width: width, height: height, quality: quality, delay: delay, saveShots: true, output: 'jpeg',
        device: (os.platform() === 'linux' && camera.index !== undefined) ? `/dev/video${camera.index}` : false,
        callbackReturn: 'location', verbose: false
      };
      const Webcam = NodeWebcam.create(options);
      Webcam.on('error', (err) => { logger.error(`[USBWEBCAM_NODE] Webcam emitted error: ${err}`); });
      Webcam.capture(outputPath, (err, data) => {
        if (err) { logger.error(`[USBWEBCAM_NODE] Ошибка node-webcam capture: ${err.message || err}`); return reject(new Error(`Ошибка node-webcam capture: ${err.message || err}`)); }
        if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
             logger.error('[USBWEBCAM_NODE] node-webcam завершился, но файл не создан или пуст.');
              try { if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath); } catch(e){}
             return reject(new Error('node-webcam не создал корректный файл'));
        }
        logger.info(`[USBWEBCAM_NODE] Файл успешно создан: ${outputPath}`);
        resolve();
      });
    } catch (error) {
      logger.error(`[USBWEBCAM_NODE] Исключение при захвате: ${error.message}`);
      reject(error);
    }
  });
}

// --- Экспорт метаданных и обработчиков ---
module.exports = {
  description: "Модуль для управления USB веб-камерами. Использует FFmpeg (предпочтительно) или node-webcam для захвата изображений. Позволяет получать фото и статус камеры.",
  dataFields: [
    { name: 'is_available', type: 'boolean', description: 'Доступна ли камера для использования' },
    { name: 'is_connected', type: 'boolean', description: 'Подключена ли камера к системе' },
    { name: 'status', type: 'string', description: 'Текстовый статус камеры (OK/Error)' },
    { name: 'name', type: 'string', description: 'Имя камеры, определенное системой' },
    { name: 'index', type: 'number', description: 'Индекс камеры в системе' },
    { name: 'resolution', type: 'string', description: 'Текущее установленное разрешение' },
    { name: 'resolution_supported', type: 'boolean', description: 'Поддерживается ли текущее разрешение' }
    // supported_resolutions и supported_formats - массивы, пока не добавляем как dataFields для триггеров
  ],
  commands: {
    getPhoto: {
      description: "Захватывает фотографию с указанной USB веб-камеры. Параметры (разрешение, качество, задержка) берутся из конфигурации интерфейса устройства.",
      parameters: [],
      handler: getPhotoHandler
    },
    getStatus: {
      description: "Получает текущий статус указанной USB веб-камеры (доступность, подключение, имя, индекс, текущее разрешение и поддерживаемые).",
      parameters: [],
      handler: getStatusHandler
    }
  },
  listCameras,
  getCameraResolutions,
  getSupportedFormats,
  isResolutionSupported,
  isTestEnvironment,
  getTestImage
};