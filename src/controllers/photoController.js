// src/controllers/photoController.js
const { Photo, Device } = require('../models');
const { Op } = require('sequelize');
const photoProcessor = require('../utils/photoProcessor');
const logger = require('../utils/logger');
const path = require('path');
const fs = require('fs');

/**
 * Получение списка фотографий с пагинацией и фильтрацией
 */
const getPhotos = async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20, 
      device_id, 
      start_date, 
      end_date,
      sort = 'newest'
    } = req.query;
    
    const offset = (parseInt(page) - 1) * parseInt(limit);
    
    // Формируем условия для фильтрации
    const where = {};
    
    if (device_id) {
      where.device_id = device_id;
    }
    
    if (start_date || end_date) {
      where.timestamp = {};
      
      if (start_date) {
        where.timestamp[Op.gte] = new Date(start_date);
      }
      
      if (end_date) {
        where.timestamp[Op.lte] = new Date(end_date);
      }
    }
    
    // Определяем порядок сортировки
    let order;
    switch (sort) {
      case 'oldest':
        order = [['timestamp', 'ASC']];
        break;
      case 'size_asc':
        order = [['size', 'ASC']];
        break;
      case 'size_desc':
        order = [['size', 'DESC']];
        break;
      case 'newest':
      default:
        order = [['timestamp', 'DESC']];
        break;
    }
    
    // Получаем список фотографий и общее количество
    const { count, rows } = await Photo.findAndCountAll({
      where,
      include: [
        {
          model: Device,
          as: 'device',
          attributes: ['id', 'name', 'location', 'type']
        }
      ],
      order,
      limit: parseInt(limit),
      offset
    });
    
    // Форматируем URL для миниатюр
    const formattedPhotos = rows.map(photo => {
      const baseUrl = `${req.protocol}://${req.get('host')}/api/photos/${photo.id}`;
      
      return {
        id: photo.id,
        device: photo.device,
        filename: photo.filename,
        size: photo.size,
        resolution: photo.resolution,
        format: photo.format,
        description: photo.description,
        timestamp: photo.timestamp,
        thumbnail_url: `${baseUrl}/thumbnail`,
        medium_url: `${baseUrl}/medium`,
        full_url: `${baseUrl}/view`
      };
    });
    
    res.status(200).json({
      total: count,
      page: parseInt(page),
      limit: parseInt(limit),
      total_pages: Math.ceil(count / parseInt(limit)),
      photos: formattedPhotos
    });
  } catch (error) {
    logger.error(`Ошибка при получении списка фотографий: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Получение метаданных фотографии по ID
 */
const getPhotoById = async (req, res) => {
  try {
    const { photoId } = req.params;
    
    const photo = await Photo.findByPk(photoId, {
      include: [
        {
          model: Device,
          as: 'device',
          attributes: ['id', 'name', 'location', 'type']
        }
      ]
    });
    
    if (!photo) {
      return res.status(404).json({ message: 'Фотография не найдена.' });
    }
    
    const baseUrl = `${req.protocol}://${req.get('host')}/api/photos/${photo.id}`;
    
    const photoData = {
      id: photo.id,
      device: photo.device,
      filename: photo.filename,
      size: photo.size,
      resolution: photo.resolution,
      format: photo.format,
      description: photo.description,
      timestamp: photo.timestamp,
      metadata: photo.metadata,
      thumbnail_url: `${baseUrl}/thumbnail`,
      medium_url: `${baseUrl}/medium`,
      full_url: `${baseUrl}/view`
    };
    
    res.status(200).json(photoData);
  } catch (error) {
    logger.error(`Ошибка при получении фотографии: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Отправка полноразмерной фотографии
 */
const viewPhoto = async (req, res) => {
  try {
    const { photoId } = req.params;
    
    const photo = await Photo.findByPk(photoId);
    
    if (!photo) {
      return res.status(404).json({ message: 'Фотография не найдена.' });
    }
    
    const fullPath = path.join(process.cwd(), 'uploads', photo.path);
    
    if (!fs.existsSync(fullPath)) {
      logger.error(`Файл фотографии не найден: ${fullPath}`);
      return res.status(404).json({ message: 'Файл фотографии не найден.' });
    }
    
    res.contentType('image/jpeg');
    res.sendFile(fullPath);
  } catch (error) {
    logger.error(`Ошибка при отправке фотографии: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Отправка миниатюры фотографии
 */
const viewThumbnail = async (req, res) => {
  try {
    const { photoId } = req.params;
    
    const photo = await Photo.findByPk(photoId);
    
    if (!photo) {
      return res.status(404).json({ message: 'Фотография не найдена.' });
    }
    
    const thumbnailPath = path.join(process.cwd(), 'uploads', photo.thumbnail_path);
    
    if (!fs.existsSync(thumbnailPath)) {
      logger.error(`Файл миниатюры не найден: ${thumbnailPath}`);
      return res.status(404).json({ message: 'Файл миниатюры не найден.' });
    }
    
    res.contentType('image/jpeg');
    res.sendFile(thumbnailPath);
  } catch (error) {
    logger.error(`Ошибка при отправке миниатюры: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Отправка фотографии среднего размера
 */
const viewMedium = async (req, res) => {
  try {
    const { photoId } = req.params;
    
    const photo = await Photo.findByPk(photoId);
    
    if (!photo) {
      return res.status(404).json({ message: 'Фотография не найдена.' });
    }
    
    const mediumPath = path.join(process.cwd(), 'uploads', photo.medium_path);
    
    if (!fs.existsSync(mediumPath)) {
      logger.error(`Файл изображения среднего размера не найден: ${mediumPath}`);
      return res.status(404).json({ message: 'Файл изображения среднего размера не найден.' });
    }
    
    res.contentType('image/jpeg');
    res.sendFile(mediumPath);
  } catch (error) {
    logger.error(`Ошибка при отправке изображения среднего размера: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Удаление фотографии
 */
const deletePhoto = async (req, res) => {
  try {
    const { photoId } = req.params;
    
    const photo = await Photo.findByPk(photoId);
    
    if (!photo) {
      return res.status(404).json({ message: 'Фотография не найдена.' });
    }
    
    // Удаляем файлы фотографии с диска
    await photoProcessor.deletePhoto(photo);
    
    // Удаляем запись из базы данных
    await photo.destroy();
    
    res.status(200).json({ message: 'Фотография успешно удалена.' });
  } catch (error) {
    logger.error(`Ошибка при удалении фотографии: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Получение списка фотографий для конкретного устройства
 */
const getDevicePhotos = async (req, res) => {
  try {
    const { id } = req.params;
    const { page = 1, limit = 20, sort = 'newest' } = req.query;
    
    // Проверяем существование устройства
    const device = await Device.findByPk(id);
    if (!device) {
      return res.status(404).json({ message: 'Устройство не найдено.' });
    }
    
    // Если устройство не является камерой, возвращаем ошибку
    if (device.type !== 'camera') {
      return res.status(400).json({ message: 'Устройство не является камерой.' });
    }
    
    const offset = (parseInt(page) - 1) * parseInt(limit);
    
    // Определяем порядок сортировки
    let order;
    switch (sort) {
      case 'oldest':
        order = [['timestamp', 'ASC']];
        break;
      case 'size_asc':
        order = [['size', 'ASC']];
        break;
      case 'size_desc':
        order = [['size', 'DESC']];
        break;
      case 'newest':
      default:
        order = [['timestamp', 'DESC']];
        break;
    }
    
    // Получаем список фотографий и общее количество
    const { count, rows } = await Photo.findAndCountAll({
      where: { device_id: id },
      order,
      limit: parseInt(limit),
      offset
    });
    
    // Форматируем URL для миниатюр
    const formattedPhotos = rows.map(photo => {
      const baseUrl = `${req.protocol}://${req.get('host')}/api/photos/${photo.id}`;
      
      return {
        id: photo.id,
        filename: photo.filename,
        size: photo.size,
        resolution: photo.resolution,
        format: photo.format,
        description: photo.description,
        timestamp: photo.timestamp,
        thumbnail_url: `${baseUrl}/thumbnail`,
        medium_url: `${baseUrl}/medium`,
        full_url: `${baseUrl}/view`
      };
    });
    
    res.status(200).json({
      device: {
        id: device.id,
        name: device.name,
        location: device.location,
        type: device.type
      },
      total: count,
      page: parseInt(page),
      limit: parseInt(limit),
      total_pages: Math.ceil(count / parseInt(limit)),
      photos: formattedPhotos
    });
  } catch (error) {
    logger.error(`Ошибка при получении списка фотографий устройства: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Обновление описания фотографии
 */
const updatePhotoDescription = async (req, res) => {
  try {
    const { photoId } = req.params;
    const { description } = req.body;
    
    const photo = await Photo.findByPk(photoId);
    
    if (!photo) {
      return res.status(404).json({ message: 'Фотография не найдена.' });
    }
    
    // Обновляем описание
    photo.description = description;
    await photo.save();
    
    res.status(200).json({
      message: 'Описание фотографии обновлено.',
      photo: {
        id: photo.id,
        description: photo.description
      }
    });
  } catch (error) {
    logger.error(`Ошибка при обновлении описания фотографии: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

/**
 * Создание тестового фото (специальный маршрут для тестов)
 * @param {Object} req - Объект запроса Express
 * @param {Object} res - Объект ответа Express
 */
const createTestPhoto = async (req, res) => {
  try {
    // Проверяем, что мы в тестовом режиме
    if (process.env.NODE_ENV !== 'test' && process.env.TESTING !== 'true') {
      return res.status(403).json({ message: 'Этот маршрут доступен только в тестовом режиме.' });
    }
    
    // Получаем данные из запроса
    const photoData = req.body;
    
    // Проверяем наличие обязательных полей
    if (!photoData.device_id) {
      return res.status(400).json({ message: 'Не указан device_id для фотографии.' });
    }
    
    // Если путь к файлу не указан или файл не существует, создаем временный путь
    if (!photoData.path) {
      const uploadsDir = path.join(process.cwd(), 'uploads');
      const deviceDir = path.join(uploadsDir, 'photos', photoData.device_id);
      const dateStr = new Date().toISOString().split('T')[0]; // Формат YYYY-MM-DD
      const dateDirPath = path.join(deviceDir, dateStr);
      
      // Создаем структуру директорий если они не существуют
      const originalDirPath = path.join(dateDirPath, 'original');
      const thumbDirPath = path.join(dateDirPath, 'thumb');
      const mediumDirPath = path.join(dateDirPath, 'medium');
      
      // Создаем директории рекурсивно
      fs.mkdirSync(originalDirPath, { recursive: true });
      fs.mkdirSync(thumbDirPath, { recursive: true });
      fs.mkdirSync(mediumDirPath, { recursive: true });
      
      // Генерируем имя файла
      const timestamp = Date.now();
      const filename = `test_${timestamp}.jpg`;
      
      // Формируем относительные пути для хранения в БД
      photoData.path = `photos/${photoData.device_id}/${dateStr}/original/${filename}`;
      photoData.thumbnail_path = `photos/${photoData.device_id}/${dateStr}/thumb/${filename}`;
      photoData.medium_path = `photos/${photoData.device_id}/${dateStr}/medium/${filename}`;
      photoData.filename = filename;
      
      // Копируем тестовое изображение если оно есть
      const testPhotoPath = path.join(process.cwd(), 'test', 'photo.test.jpg');
      
      if (fs.existsSync(testPhotoPath)) {
        // Копируем тестовое изображение в нужные директории
        fs.copyFileSync(testPhotoPath, path.join(uploadsDir, photoData.path));
        fs.copyFileSync(testPhotoPath, path.join(uploadsDir, photoData.thumbnail_path));
        fs.copyFileSync(testPhotoPath, path.join(uploadsDir, photoData.medium_path));
        
        // Обновляем размер изображения
        const stats = fs.statSync(testPhotoPath);
        photoData.size = stats.size;
      } else {
        // Создаем пустой файл если тестового изображения нет
        const emptyBuffer = Buffer.from([]);
        fs.writeFileSync(path.join(uploadsDir, photoData.path), emptyBuffer);
        fs.writeFileSync(path.join(uploadsDir, photoData.thumbnail_path), emptyBuffer);
        fs.writeFileSync(path.join(uploadsDir, photoData.medium_path), emptyBuffer);
        photoData.size = 0;
      }
    }
    
    // Добавляем недостающие поля со значениями по умолчанию
    if (!photoData.resolution) photoData.resolution = '640x480';
    if (!photoData.format) photoData.format = 'JPEG';
    if (!photoData.metadata) photoData.metadata = {};
    if (!photoData.timestamp) photoData.timestamp = new Date();
    
    // Создаем запись о фото в БД
    const photo = await Photo.create({
      device_id: photoData.device_id,
      command_id: photoData.command_id || null,
      filename: photoData.filename,
      path: photoData.path,
      thumbnail_path: photoData.thumbnail_path,
      medium_path: photoData.medium_path,
      size: photoData.size || 0,
      resolution: photoData.resolution,
      format: photoData.format,
      description: photoData.description || 'Тестовое фото',
      metadata: photoData.metadata,
      timestamp: photoData.timestamp
    });
    
    // Отвечаем клиенту
    res.status(201).json({
      message: 'Тестовое фото создано успешно',
      photo: {
        id: photo.id,
        device_id: photo.device_id,
        filename: photo.filename,
        size: photo.size,
        resolution: photo.resolution,
        format: photo.format,
        description: photo.description,
        timestamp: photo.timestamp
      }
    });
  } catch (error) {
    logger.error(`Ошибка при создании тестового фото: ${error.message}`);
    res.status(500).json({ message: 'Внутренняя ошибка сервера.' });
  }
};

module.exports = {
  getPhotos,
  getPhotoById,
  viewPhoto,
  viewThumbnail,
  viewMedium,
  deletePhoto,
  getDevicePhotos,
  updatePhotoDescription,
  createTestPhoto
};