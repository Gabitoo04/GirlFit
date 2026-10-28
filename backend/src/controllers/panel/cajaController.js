// Cierre de caja
const caja = require('../../services/cajaService');
const bitacoraService = require('../../services/bitacoraService');

module.exports = {
  async obtener(req, res, next) {
    try { res.json(await caja.obtener(req.query.fecha)); } catch (e) { next(e); }
  },

  async historial(req, res, next) {
    try { res.json(await caja.historial(req.query)); } catch (e) { next(e); }
  },

  async cerrar(req, res, next) {
    try {
      const r = await caja.cerrar(req.body || {}, req.session.userId);
      const signo = r.diferencia > 0 ? 'sobrante' : r.diferencia < 0 ? 'faltante' : 'sin diferencia';
      await bitacoraService.desdeReq(req, 'CIERRE_CAJA',
        `Cerró la caja del ${r.fecha.split('-').reverse().join('/')}: efectivo esperado S/ ${r.esperadoEfectivo.toFixed(2)}, contado S/ ${r.declarado.toFixed(2)} (${signo}${r.diferencia ? ' S/ ' + Math.abs(r.diferencia).toFixed(2) : ''}), total cobrado S/ ${r.totalCobrado.toFixed(2)}`,
        { modulo: 'caja', entidad: 'cierres_caja', entidad_id: r.id, detalle: r });
      res.status(201).json({ success: true, ...r });
    } catch (e) { next(e); }
  },

  // Salida de efectivo (egreso): se resta del efectivo esperado del día
  async registrarEgreso(req, res, next) {
    try {
      const r = await caja.registrarEgreso(req.body || {}, req.session.userId);
      await bitacoraService.desdeReq(req, 'EGRESO_CAJA', `Registró una salida de efectivo de S/ ${r.monto.toFixed(2)} (${r.categoria}): ${r.motivo}`,
        { modulo: 'caja', entidad: 'egresos_caja', entidad_id: r.id, detalle: r });
      res.status(201).json(r);
    } catch (e) { next(e); }
  },

  async anularEgreso(req, res, next) {
    try {
      const motivo = (req.body || {}).motivo;
      const r = await caja.anularEgreso(req.params.id, motivo, req.session.userId);
      await bitacoraService.desdeReq(req, 'ANULACION', `Anuló la salida de efectivo de S/ ${r.monto.toFixed(2)} (${r.categoria}): ${String(motivo || '').trim()}`,
        { modulo: 'caja', entidad: 'egresos_caja', entidad_id: r.id });
      res.json({ success: true, ...r });
    } catch (e) { next(e); }
  }
};
