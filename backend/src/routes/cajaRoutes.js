// Cierre de caja (permiso: opción "caja")
const express = require('express');
const router = express.Router();
const caja = require('../services/cajaService');
const bitacoraService = require('../services/bitacoraService');

router.get('/', async (req, res, next) => {
  try { res.json(await caja.obtener(req.query.fecha)); } catch (e) { next(e); }
});

router.get('/historial', async (req, res, next) => {
  try { res.json(await caja.historial(req.query)); } catch (e) { next(e); }
});

router.post('/cerrar', async (req, res, next) => {
  try {
    const r = await caja.cerrar(req.body || {}, req.session.userId);
    const signo = r.diferencia > 0 ? 'sobrante' : r.diferencia < 0 ? 'faltante' : 'sin diferencia';
    await bitacoraService.desdeReq(req, 'CIERRE_CAJA',
      `Cerró la caja del ${r.fecha.split('-').reverse().join('/')}: efectivo esperado S/ ${r.esperadoEfectivo.toFixed(2)}, contado S/ ${r.declarado.toFixed(2)} (${signo}${r.diferencia ? ' S/ ' + Math.abs(r.diferencia).toFixed(2) : ''}), total cobrado S/ ${r.totalCobrado.toFixed(2)}`,
      { modulo: 'caja', entidad: 'cierres_caja', entidad_id: r.id, detalle: r });
    res.status(201).json({ success: true, ...r });
  } catch (e) { next(e); }
});

module.exports = router;
