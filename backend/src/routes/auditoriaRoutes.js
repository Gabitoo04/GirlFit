// Módulo de Auditoría (permiso: opción "auditoria" en Perfiles)
const express = require('express');
const router = express.Router();
const auditoria = require('../services/auditoriaService');

router.get('/actividad', async (req, res, next) => {
  try { res.json(await auditoria.listarActividad(req.query)); } catch (e) { next(e); }
});

router.get('/actividad/filtros', async (req, res, next) => {
  try { res.json(await auditoria.opcionesFiltroActividad()); } catch (e) { next(e); }
});

router.get('/actividad/exportar', async (req, res, next) => {
  try {
    const csv = await auditoria.exportarActividadCSV(req.query);
    const hoy = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="auditoria_actividad_${hoy}.csv"`);
    res.send(csv);
  } catch (e) { next(e); }
});

router.get('/pagos', async (req, res, next) => {
  try { res.json(await auditoria.listarPagos(req.query)); } catch (e) { next(e); }
});

module.exports = router;
