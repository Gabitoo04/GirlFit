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

// Todas las actividades (Para el Módulo Historial de Actividad)
router.get('/todas', async (req, res) => {
  try {
    let dateFilter = '';
    const queryParams = [];
    if (req.query.fecha) {
        dateFilter = 'WHERE DATE(b.fecha) = ?';
        queryParams.push(req.query.fecha);
    }
    const [actividades] = await pool.execute(`
      SELECT b.id, b.accion, b.descripcion, b.fecha, u.nombre as usuario
      FROM bitacora b
      LEFT JOIN usuarios u ON b.usuario_id = u.id
      ${dateFilter}
      ORDER BY b.fecha DESC
      LIMIT 1000`, queryParams);
    res.json(actividades);
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener bitácora' });
  }
});

module.exports = router;
