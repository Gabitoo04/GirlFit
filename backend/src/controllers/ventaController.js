const ventaService = require('../services/ventaService');
class VentaController {
  async procesar(req, res) {
    try {
      const { cliente_id, carrito, metodo_pago, comprobante } = req.body;
      const total = await ventaService.procesarVenta(cliente_id, carrito, metodo_pago, comprobante);
      res.json({ success: true, total });
    } catch (error) {
      res.status(400).json({ error: error.message });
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