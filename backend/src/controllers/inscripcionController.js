const bitacoraService = require('../services/bitacoraService');
const inscripcionService = require('../services/inscripcionService');
const pagoOnlineService = require('../services/pagoOnlineService');
const { registrarRechazo } = require('../services/pasarela/bitacora');

class InscripcionController {
  async inscribir(req, res, next) {
    try {
      const { cliente } = await inscripcionService.procesarInscripcionCompleta(req.body, req.session.userId, { ip: req.ip });
      await bitacoraService.desdeReq(req, 'CREACION', 'Procesó inscripción rápida para: ' + req.body.nombre, { modulo: 'inscripcion', entidad: 'clientes', entidad_id: cliente.id, detalle: { plan: req.body.membresia_tipo, metodo_pago: req.body.metodo_pago } });
      res.json({ success: true, cliente_id: cliente.id });
    } catch (error) {
      next(error); // validaciones 400 y patrones faciales: manejador central
    }
  }

  // POST /api/inscripcion/online { ...datos de la clienta, token, clave }
  async inscribirOnline(req, res, next) {
    try {
      const r = await pagoOnlineService.inscribir(req.body, req.session.userId, req.ip);
      const tx = r.transaccion;
      if (!r.repetido) {
        await bitacoraService.desdeReq(req, 'PAGO_EN_LINEA',
          `Inscripción pagada en línea de ${req.body.nombre} (${r.resultado.plan.nombre}): S/ ${tx.monto} con ${tx.tarjeta_marca || tx.metodo} •••• ${tx.tarjeta_ultimos4}, ${r.resultado.pago.comprobante}`,
          { modulo: 'inscripcion', entidad: 'pagos', entidad_id: tx.pago_id, detalle: { referencia: tx.referencia, proveedor: tx.proveedor, modo_prueba: !!tx.modo_prueba } });
      }
      res.json({ success: true, cliente_id: tx.cliente_id, pago_id: tx.pago_id, referencia: tx.referencia, repetido: r.repetido });
    } catch (error) {
      await registrarRechazo(req, error, 'inscripcion', `Inscripción de ${req.body && req.body.nombre}`);
      next(error);
    }
  }
}
module.exports = new InscripcionController();
