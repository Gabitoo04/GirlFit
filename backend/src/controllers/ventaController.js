const ventaService = require('../services/ventaService');
const bitacoraService = require('../services/bitacoraService');
class VentaController {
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