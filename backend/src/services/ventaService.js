const { AppError } = require('../utils/errores');
const ventaRepository = require('../repositories/ventaRepository');

const { METODOS_PAGO } = require('../utils/constantes');

class VentaService {
  async procesarVenta(cliente_id, carrito, metodo_pago, comprobante, usuarioId = null) {
    if (!cliente_id) throw new AppError('Cliente no identificado. Debes seleccionar un cliente.');
    if (!carrito || carrito.length === 0) throw new AppError('El carrito está vacío.');
    if (!METODOS_PAGO.includes(metodo_pago)) throw new AppError('Método de pago inválido.');

    return await ventaRepository.ejecutarVenta(cliente_id, carrito, metodo_pago, comprobante, usuarioId);
  }

  async historial(cliente_id) {
    return await ventaRepository.obtenerMisCompras(cliente_id);
  }
}
module.exports = new VentaService();
