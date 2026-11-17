const ventaService = require('../../services/ventaService');
const bitacoraService = require('../../services/bitacoraService');
class VentaController {
  // GET /api/ventas/pedidos-web: pedidos de la página web para recoger en recepción
  async pedidosWeb(req, res, next) {
    try { res.json(await ventaService.pedidosWeb()); } catch (e) { next(e); }
  }

  // POST /api/ventas/:id/entregar { metodo_pago? } (contraentrega: cómo pagó al recibir)
  async entregar(req, res, next) {
    try {
      const metodo = req.body && req.body.metodo_pago;
      await ventaService.entregar(req.params.id, req.session.userId, { metodo_pago: metodo, operacion: req.body && req.body.operacion, partes: req.body && Array.isArray(req.body.partes) ? req.body.partes : undefined });
      await bitacoraService.desdeReq(req, 'MODIFICACION', `Entregó el pedido web #${req.params.id}${metodo ? ` (cobrado al recibir en ${metodo === 'Mixto' ? 'partes' : metodo})` : ''}`, { modulo: 'productos', entidad: 'ventas', entidad_id: Number(req.params.id) });
      res.json({ success: true });
    } catch (e) { next(e); }
  }

  // POST /api/ventas/:id/enviar { repartidor }: el delivery sale del gimnasio (Por enviar -> En camino)
  async enviar(req, res, next) {
    try {
      const r = await require('../../services/deliveryService').enviar(req.params.id, req.body && req.body.repartidor, req.session.userId);
      await bitacoraService.desdeReq(req, 'MODIFICACION', `Envió el pedido web #${r.id} con ${r.repartidor}`, { modulo: 'productos', entidad: 'ventas', entidad_id: r.id });
      res.json(r);
    } catch (e) { next(e); }
  }

  // GET/PUT /api/ventas/delivery/config: costo del envío y desde cuánto es gratis
  async configDelivery(req, res, next) {
    try {
      const delivery = require('../../services/deliveryService');
      if (req.method === 'GET') return res.json(delivery.config());
      const c = delivery.guardarConfig(req.body || {});
      await bitacoraService.desdeReq(req, 'MODIFICACION', `Cambió el delivery: ${c.activo ? 'activo' : 'apagado'}, S/ ${c.costo.toFixed(2)}${c.gratis_desde !== null ? `, gratis desde S/ ${c.gratis_desde.toFixed(2)}` : ''}`, { modulo: 'gestion_tienda' });
      res.json(c);
    } catch (e) { next(e); }
  }

  // POST /api/ventas/cotizar { cliente_id, carrito }: total con el descuento de socia (si tiene membresía vigente)
  async cotizar(req, res, next) {
    try {
      const { cliente_id, carrito } = req.body || {};
      if (!Array.isArray(carrito) || !carrito.length) return res.json({ total: 0, descuento: 0, socia: false, lineas: [] });
      res.json(await require('../../repositories/ventaRepository').cotizar(carrito.slice(0, 50), Number(cliente_id) || null));
    } catch (e) { next(e); }
  }

  async procesar(req, res, next) {
    try {
      const { cliente_id, carrito, metodo_pago, comprobante, partes, operacion } = req.body;
      const r = await ventaService.procesarVenta(cliente_id, carrito, metodo_pago, comprobante, req.session.userId, { partes, operacion });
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
      const cliente_id = Number(req.query.cliente_id || (req.body && req.body.cliente_id));
      if (!Number.isInteger(cliente_id) || cliente_id < 1) return res.status(400).json({ error: 'Indica la clienta.' });
      const historial = await ventaService.historial(cliente_id);
      res.json(historial);
    } catch (error) {
      res.status(500).json({ error: 'Error obteniendo historial' });
    }
  }
}
module.exports = new VentaController();