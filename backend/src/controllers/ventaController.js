const ventaService = require('../services/ventaService');
const bitacoraService = require('../services/bitacoraService');
const pagoOnlineService = require('../services/pagoOnlineService');
const { registrarRechazo } = require('../services/pasarela/bitacora');
class VentaController {
  // POST /api/ventas/online { cliente_id, carrito, token, clave, pago }
  async procesarOnline(req, res, next) {
    try {
      const r = await pagoOnlineService.vender(req.body, req.session.userId);
      const tx = r.transaccion;
      if (!r.repetido) {
        const v = r.resultado.venta;
        await bitacoraService.desdeReq(req, 'PAGO_EN_LINEA',
          `Venta #${v.ventaId} pagada en línea por la clienta #${tx.cliente_id}: S/ ${Number(tx.monto).toFixed(2)} con ${tx.tarjeta_marca || tx.metodo}${tx.tarjeta_ultimos4 ? ' •••• ' + tx.tarjeta_ultimos4 : ''} (${v.items.length} producto(s))`,
          { modulo: 'productos', entidad: 'ventas', entidad_id: v.ventaId, detalle: { pago_id: v.pagoId, items: v.items, total: v.montoTotal, referencia: tx.referencia, proveedor: tx.proveedor } });
      }
      res.json({ success: true, total: Number(tx.monto), pago_id: tx.pago_id, referencia: tx.referencia, repetido: r.repetido });
    } catch (error) {
      await registrarRechazo(req, error, 'productos', `Venta de tienda a la clienta #${req.body && req.body.cliente_id}`);
      next(error);
    }
  }

  async procesar(req, res, next) {
    try {
      const { cliente_id, carrito, metodo_pago, comprobante } = req.body;
      const r = await ventaService.procesarVenta(cliente_id, carrito, metodo_pago, comprobante, req.session.userId);
      await bitacoraService.desdeReq(req, 'VENTA_TIENDA',
        `Venta #${r.ventaId} a la clienta #${cliente_id}: S/ ${r.montoTotal.toFixed(2)} en ${metodo_pago} (${r.items.length} producto(s))`,
        { modulo: 'productos', entidad: 'ventas', entidad_id: r.ventaId, detalle: { pago_id: r.pagoId, items: r.items, total: r.montoTotal } });
      res.json({ success: true, total: r.montoTotal });
    } catch (error) {
      next(error);
    }
  }

  async misCompras(req, res) {
    try {
      // Por ahora el cliente_id vendra en query o body, ya que el admin revisa
      const cliente_id = req.query.cliente_id || req.body.cliente_id;
      const historial = await ventaService.historial(cliente_id);
      res.json(historial);
    } catch (error) {
      res.status(500).json({ error: 'Error obteniendo historial' });
    }
  }
}
module.exports = new VentaController();