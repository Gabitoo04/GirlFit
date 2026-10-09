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

// Compara un pago en línea con lo que registra la pasarela
router.get('/pagos/:id/verificar', async (req, res, next) => {
  try { res.json(await require('../services/pagoOnlineService').verificarPago(req.params.id)); } catch (e) { next(e); }
});

// Todos los intentos de cobro en línea (incluye los rechazados, que no generan pago)
router.get('/transacciones', async (req, res, next) => {
  try { res.json(await auditoria.listarTransacciones(req.query)); } catch (e) { next(e); }
});

module.exports = router;
