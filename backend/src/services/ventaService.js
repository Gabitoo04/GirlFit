const ventaRepository = require('../repositories/ventaRepository');

const METODOS_PAGO = ['Efectivo', 'Yape', 'Plin', 'Transferencia', 'Tarjeta'];

class VentaService {
  async procesarVenta(cliente_id, carrito, metodo_pago, comprobante) {
    if (!cliente_id) throw new Error('Cliente no identificado. Debes seleccionar un cliente.');
    if (!carrito || carrito.length === 0) throw new Error('El carrito está vacío.');
    if (!METODOS_PAGO.includes(metodo_pago)) throw new Error('Método de pago inválido.');

    return await ventaRepository.ejecutarVenta(cliente_id, carrito, metodo_pago, comprobante);
  }

  async historial(cliente_id) {
    return await ventaRepository.obtenerMisCompras(cliente_id);
  }
}
module.exports = new VentaService();
