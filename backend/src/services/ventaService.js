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
  // envio: delivery de la web (deliveryService.validarEnvio + costo); con contraentrega el pago queda Pendiente
  async procesarVenta(cliente_id, carrito, metodo_pago, comprobante, usuarioId = null, { canal = 'Presencial', entrega = 'Inmediata', partes = null, envio = null, operacion = null } = {}) {
    this.validarCarrito(cliente_id, carrito);
    if (carrito.length > 50) throw new AppError('El carrito tiene demasiados productos (máximo 50 líneas).');
    // A una clienta dada de baja o inactiva no se le vende (ni con su descuento de socia)
    const idClienta = Number(cliente_id);
    if (!Number.isInteger(idClienta) || idClienta < 1) throw new AppError('Cliente no identificado. Debes seleccionar un cliente.');
    const [[cl]] = await require('../config/db').pool.query('SELECT estado FROM clientes WHERE id = ?', [idClienta]);
    if (!cl || cl.estado !== 'Activo') throw new AppError('La clienta no existe o no está activa.');
    if (!METODOS_PAGO.includes(metodo_pago) && metodo_pago !== 'Mixto') throw new AppError('Método de pago inválido.');
    if (metodo_pago === 'Mixto' && canal !== 'Presencial') throw new AppError('El pago en partes es solo para cobros en recepción.');

    return await ventaRepository.ejecutarVenta(cliente_id, carrito, metodo_pago, comprobante, usuarioId, canal, entrega, partes, envio, operacion);
  }

  pedidosWeb() { return ventaRepository.pedidosWeb(); }

  // Recojo en el gimnasio: Por recoger -> Entregado. Delivery: lo maneja deliveryService (con el cobro contraentrega).
  async entregar(ventaId, usuarioId, datos = {}) {
    const [[v]] = await require('../config/db').pool.query('SELECT tipo_entrega FROM ventas WHERE id = ?', [Number(ventaId)]);
    if (v && v.tipo_entrega === 'Delivery') return require('./deliveryService').entregar(ventaId, usuarioId, datos);
    if (!await ventaRepository.marcarEntregado(ventaId, usuarioId)) {
      throw new AppError('Ese pedido no está pendiente de entrega (ya se entregó o se anuló).', 409);
    }
  }

  async historial(cliente_id) {
    return await ventaRepository.obtenerMisCompras(cliente_id);
  }
}
module.exports = new VentaService();
