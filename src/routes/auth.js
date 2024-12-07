// src/routes/auth.js

const express = require('express');
const router = express.Router();

router.get('/keyinfo', (req, res) => {
  // Здесь мы полагаемся на то, что middleware authenticate уже прошел
  // и в req.apiKey уже есть информация о роли.
  const { key, role } = req.apiKey;
  res.status(200).json({
    valid: true,
    key,
    role,
  });
});

module.exports = router;
