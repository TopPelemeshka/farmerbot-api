// src/middlewares/authorize.js

module.exports = (allowedRoles = []) => {
    return (req, res, next) => {
      const userRole = req.apiKey.role;
  
      // Если в allowedRoles пусто, значит доступен всем,
      // но ниже мы можем добавить дополнительные проверки.
      if (allowedRoles.length > 0 && !allowedRoles.includes(userRole)) {
        return res.status(403).json({ message: 'Недостаточно прав для данного действия.' });
      }
  
      // Дополнительная логика для read_only: только GET
      if (userRole === 'read_only' && req.method !== 'GET') {
        return res.status(403).json({ message: 'Ваш ключ только для чтения. Нельзя выполнять данный запрос.' });
      }
  
      next();
    };
  };
  