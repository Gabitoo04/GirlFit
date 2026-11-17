const bitacoraService = require('../../services/bitacoraService');
const { diferencias } = require('../../services/bitacoraService');
const PagoService = require("../../services/pagoService");

const CAMPOS_AUDITADOS = ['concepto', 'monto', 'metodo_pago', 'estado', 'comprobante', 'cliente_id'];

class PagoController {
  async getAll(req, res, next) {
    try {
      res.json(await PagoService.getAll(req.query));
    } catch (error) {
      next(error);
    }
  }
  async getById(req, res, next) {
    try {
      const record = await PagoService.getById(req.params.id);
      if (record) res.json(record);
      else res.status(404).json({ error: "Pago no encontrado" });
    } catch (error) {
      next(error);
    }
  }
  async create(req, res, next) {
    try {
      const pago = await PagoService.create(req.body, req.session.userId);
      await bitacoraService.desdeReq(req, 'CREACION',
        `Registró pago ${pago.comprobante || '#' + pago.id}: S/ ${pago.monto} (${pago.metodo_pago}, ${pago.estado}) - ${pago.concepto}`,
        { modulo: 'pagos', entidad: 'pagos', entidad_id: pago.id, detalle: { monto: pago.monto, metodo_pago: pago.metodo_pago, estado: pago.estado, cliente_id: pago.cliente_id } });
      res.status(201).json(pago);
    } catch (error) {
      next(error);
    }
  }
  async update(req, res, next) {
    try {
      const r = await PagoService.update(req.params.id, req.body, req.session.userId);
      if (!r) return res.status(404).json({ error: "Pago no encontrado" });
      const cambios = diferencias(r.antes, r.pago.toJSON(), CAMPOS_AUDITADOS);
      if (Object.keys(cambios).length > 0) {
        await bitacoraService.desdeReq(req, 'MODIFICACION', `Editó el pago ${r.pago.comprobante || '#' + r.pago.id}`,
          { modulo: 'pagos', entidad: 'pagos', entidad_id: r.pago.id, detalle: cambios });
      }
      res.json(r.pago);
    } catch (error) {
      next(error);
    }
  }
  // POST /api/pagos/:id/anular { motivo }
  async anular(req, res, next) {
    try {
      // Anular una nota de venta exige el PIN de autorización del día (todos los perfiles)
      await require('../../services/pinAnulacionService').verificar(req.body && req.body.pin, req.session.userId, req);
      const r = await PagoService.anular(req.params.id, req.body && req.body.motivo, req.session.userId);
      const extras = [];
      if (r.membresiaCancelada) extras.push(`membresía "${r.membresiaCancelada.tipo}" cancelada`);
      if (r.cambioDeshecho) extras.push(`se deshizo el cambio: la membresía volvió a "${r.cambioDeshecho.vuelveA}"`);
      if (r.stockDevuelto.length) extras.push(`stock devuelto de ${r.stockDevuelto.length} producto(s)`);
      if (r.reembolso) extras.push(`reembolsado en la pasarela (${r.reembolso.referencia})`);
      for (const n of r.notasCredito) extras.push(`nota de crédito ${n.serie}-${n.numero} para la boleta ${n.boleta}${n.modo === 'pruebas' ? ' (pruebas)' : ''}`);
      await bitacoraService.desdeReq(req, 'ANULACION',
        `Anuló el pago ${r.pago.comprobante || '#' + r.pago.id} (S/ ${r.pago.monto}). Motivo: ${r.pago.anulado_motivo}${extras.length ? ' · ' + extras.join(', ') : ''}`,
        { modulo: 'pagos', entidad: 'pagos', entidad_id: r.pago.id, detalle: { motivo: r.pago.anulado_motivo, monto: r.pago.monto, membresia: r.membresiaCancelada, stock_devuelto: r.stockDevuelto, reembolso: r.reembolso, notas_credito: r.notasCredito } });
      res.json({ success: true, membresiaCancelada: r.membresiaCancelada, cambioDeshecho: r.cambioDeshecho, stockDevuelto: r.stockDevuelto.length, reembolsado: !!r.reembolso, notasCredito: r.notasCredito });
      if (r.notasCredito.length) require('../../services/facturacion').procesar(); // se envía sin esperar
    } catch (error) {
      next(error);
    }
  }
  // Los pagos ya no se borran (historial contable)
  async delete(req, res) {
    res.status(405).json({ error: 'Los pagos no se eliminan: usa "Anular" indicando el motivo.' });
  }
}

module.exports = new PagoController();
