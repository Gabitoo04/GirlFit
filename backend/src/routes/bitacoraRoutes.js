const express = require('express');
const router = express.Router();
const { pool } = require('../config/db');

// Últimas 24 horas (Para el Dashboard)
router.get('/reciente', async (req, res) => {
  try {
    const [actividades] = await pool.execute(`
      SELECT b.id, b.accion, b.descripcion, b.fecha, u.nombre as usuario
      FROM bitacora b
      LEFT JOIN usuarios u ON b.usuario_id = u.id
      WHERE b.fecha >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
      ORDER BY b.fecha DESC
      LIMIT 10
    `);
    res.json(actividades);
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener bitácora' });
  }
});

module.exports = router;
