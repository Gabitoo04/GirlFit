const ventaRepository = require('../repositories/ventaRepository');
class VentaService {
  async procesarVenta(cliente_id, carrito, comprobante) {
    if (!cliente_id) throw new Error('Cliente no identificado. Debes seleccionar un cliente.');
    if (!carrito || carrito.length === 0) throw new Error('El carrito está vacío.');

    let montoTotal = 0;
    for (const item of carrito) {
      montoTotal += (item.precio * item.cantidad);
    }

    await ventaRepository.ejecutarVenta(cliente_id, montoTotal, carrito, comprobante);
    return montoTotal;
  }
  
  async historial(cliente_id) {
    return await ventaRepository.obtenerMisCompras(cliente_id);
  }
}
module.exports = new VentaService();