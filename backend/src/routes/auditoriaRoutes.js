// Módulo de Auditoría (permiso: opción "auditoria" en Perfiles)
const express = require('express');
const router = express.Router();
const auditoria = require('../services/auditoriaService');
const { enviarCSV } = require('../utils/csv');

router.get('/actividad', async (req, res, next) => {
  try { res.json(await auditoria.listarActividad(req.query)); } catch (e) { next(e); }
});

router.get('/actividad/filtros', async (req, res, next) => {
  try { res.json(await auditoria.opcionesFiltroActividad()); } catch (e) { next(e); }
});

router.get('/actividad/exportar', async (req, res, next) => {
  try {
    enviarCSV(res, 'auditoria_actividad', await auditoria.exportarActividadCSV(req.query));
  } catch (e) { next(e); }
});

router.get('/pagos', async (req, res, next) => {
  try { res.json(await auditoria.listarPagos(req.query)); } catch (e) { next(e); }
});

module.exports = router;
