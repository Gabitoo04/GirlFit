// Cierre de caja (permiso: opción "caja", se valida al montar el router en app.js)
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const caja = require('../../controllers/panel/cajaController');

router.get('/', caja.obtener);
router.get('/historial', caja.historial);
router.post('/cerrar', caja.cerrar);
router.post('/egresos', caja.registrarEgreso);
router.post('/egresos/:id/anular', caja.anularEgreso);
// Gastos del local (pestaña Gastos): lista del mes y foto del recibo
router.get('/gastos', caja.gastos);
router.post('/egresos/:id/foto', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/octet-stream'], limit: '12mb' }), caja.subirFotoEgreso);
router.get('/egresos/:id/foto', caja.verFotoEgreso);

// Planilla del personal (pestaña Planilla): además de Caja, pide el permiso de Personal (los sueldos son reservados)
const { requireOpcion } = require('../../middlewares/authMiddleware');
const planilla = require('../../services/planillaService');
const bitacora = require('../../services/bitacoraService');
const json = (fn) => async (req, res, next) => { try { res.json(await fn(req)); } catch (e) { next(e); } };
router.get('/planilla', requireOpcion('usuarios'), json((req) => planilla.resumen(req.query.mes)));
router.put('/planilla/:id/forma', requireOpcion('usuarios'), json(async (req) => {
  const r = await planilla.configurar(req.params.id, req.body || {});
  await bitacora.desdeReq(req, 'MODIFICACION', `Configuró el pago de ${r.nombre}: ${r.forma_pago} (${r.sueldo !== null ? `sueldo S/ ${r.sueldo.toFixed(2)}` : `S/ ${r.tarifa.toFixed(2)} ${r.forma_pago === 'Por hora' ? 'por hora' : 'por clase'}`})`, { modulo: 'caja', entidad: 'usuarios', entidad_id: r.id });
  return r;
}));
router.post('/planilla/:id/pagar', requireOpcion('usuarios'), json(async (req) => {
  const r = await planilla.pagar(req.params.id, req.body || {}, req.session.userId);
  await bitacora.desdeReq(req, 'CREACION', `${r.motivo} (S/ ${r.monto.toFixed(2)} en efectivo de la caja)`, { modulo: 'caja', entidad: 'egresos_caja', entidad_id: r.id });
  return r;
}));

module.exports = router;
