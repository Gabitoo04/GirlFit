const { AppError } = require('../utils/errores');
const ventaRepository = require('../repositories/ventaRepository');

const { METODOS_PAGO } = require('../utils/constantes');

class VentaService {
  validarCarrito(cliente_id, carrito) {
    if (!cliente_id) throw new AppError('Cliente no identificado. Debes seleccionar un cliente.');
    if (!Array.isArray(carrito) || carrito.length === 0) throw new AppError('El carrito está vacío.');
  }

  // canal 'En línea' = ya cobrado por la pasarela (pagoOnlineService)
  // partes: pago en partes en recepción (metodo_pago = 'Mixto'), ver utils/pagoPartes.js
  async procesarVenta(cliente_id, carrito, metodo_pago, comprobante, usuarioId = null, { canal = 'Presencial', entrega = 'Inmediata', partes = null } = {}) {
    this.validarCarrito(cliente_id, carrito);
    if (!METODOS_PAGO.includes(metodo_pago) && metodo_pago !== 'Mixto') throw new AppError('Método de pago inválido.');
    if (metodo_pago === 'Mixto' && canal !== 'Presencial') throw new AppError('El pago en partes es solo para cobros en recepción.');

    return await ventaRepository.ejecutarVenta(cliente_id, carrito, metodo_pago, comprobante, usuarioId, canal, entrega, partes);
  }

  pedidosWeb() { return ventaRepository.pedidosWeb(); }

  async entregar(ventaId, usuarioId) {
    if (!await ventaRepository.marcarEntregado(ventaId, usuarioId)) {
      throw new AppError('Ese pedido no está pendiente de entrega (ya se entregó o se anuló).', 409);
    }
  }

  async historial(cliente_id) {
    return await ventaRepository.obtenerMisCompras(cliente_id);
  }
}
module.exports = new VentaService();
