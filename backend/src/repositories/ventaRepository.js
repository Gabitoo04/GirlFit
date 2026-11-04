const { AppError } = require('../utils/errores');
const { precioVigente } = require('../utils/constantes');
const { sequelize } = require('../models');
const { QueryTypes } = require('sequelize');

// Une las líneas del mismo producto (el mismo producto en dos líneas se saltaba la revisión de stock)
function juntarLineas(carrito) {
  const porProducto = new Map();
  for (const item of carrito) {
    const cantidad = parseInt(item.cantidad, 10);
    if (!cantidad || cantidad <= 0) throw new AppError('Cantidad inválida en el carrito.');
    const id = Number(item.id);
    if (!Number.isInteger(id) || id <= 0) throw new AppError('Producto inválido en el carrito.');
    porProducto.set(id, (porProducto.get(id) || 0) + cantidad);
  }
  return [...porProducto].map(([id, cantidad]) => ({ id, cantidad }));
}

class VentaRepository {
  // Total del carrito con precios y stock de la BD, sin guardar nada (para cobrar en línea antes de registrar)
  async calcularTotal(carrito) {
    let total = 0;
    for (const { id, cantidad } of juntarLineas(carrito)) {
      const [producto] = await sequelize.query(
        "SELECT id, nombre, precio, precio_oferta, oferta_hasta, stock FROM productos WHERE id = ? AND estado = 'Activo'",
        { replacements: [id], type: QueryTypes.SELECT }
      );
      if (!producto) throw new AppError('Producto no disponible.');
      if (producto.stock < cantidad) throw new AppError(`Stock insuficiente para ${producto.nombre} (quedan ${producto.stock}).`);
      total += precioVigente(producto) * cantidad;
    }
    return Math.round(total * 100) / 100;
  }

  async ejecutarVenta(cliente_id, carrito, metodo_pago, comprobante, usuarioId = null, canal = 'Presencial', entrega = 'Inmediata', partes = null) {
    const t = await sequelize.transaction();
    try {
      // 1. Validar productos, precios y stock desde la BD (no confiar en el navegador)
      let montoTotal = 0;
      const items = [];
      for (const { id, cantidad } of juntarLineas(carrito)) {
        const [producto] = await sequelize.query(
          "SELECT id, nombre, precio, precio_oferta, oferta_hasta, stock FROM productos WHERE id = ? AND estado = 'Activo' FOR UPDATE",
          { replacements: [id], type: QueryTypes.SELECT, transaction: t }
        );
        if (!producto) throw new AppError('Producto no disponible.');
        if (producto.stock < cantidad) throw new AppError(`Stock insuficiente para ${producto.nombre} (quedan ${producto.stock}).`);

        const precio = precioVigente(producto); // con la oferta vigente, si la hay
        montoTotal += precio * cantidad;
        items.push({ id: producto.id, cantidad, precio });
      }

      // Pago en partes: las partes deben sumar justo el total calculado aquí (no el del navegador)
      const pagoPartes = require('../utils/pagoPartes');
      const cobro = pagoPartes.metodoYPartes(metodo_pago, partes, montoTotal, { canal });

      // 2. Insertar en pagos
      const [pagoId] = await sequelize.query(
        "INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, canal, estado, comprobante, fecha_pago, registrado_por) VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?)",
        { replacements: [cliente_id, 'Compra Tienda', montoTotal, metodo_pago, canal, 'Pagado', comprobante || null, usuarioId], type: QueryTypes.INSERT, transaction: t }
      );

      // Misma numeración de Nota de Venta que inscripciones y renovaciones
      await sequelize.query(
        "UPDATE pagos SET comprobante = CONCAT('NV-', LPAD(id, 6, '0')) WHERE id = ? AND comprobante IS NULL",
        { replacements: [pagoId], type: QueryTypes.UPDATE, transaction: t }
      );

      await pagoPartes.guardarPartes((sql, params) => sequelize.query(sql, { replacements: params, type: QueryTypes.INSERT, transaction: t }), pagoId, cobro.partes);

      // 3. Insertar en ventas
      const [ventaId] = await sequelize.query(
        "INSERT INTO ventas (cliente_id, pago_id, total, entrega) VALUES (?, ?, ?, ?)",
        { replacements: [cliente_id, pagoId, montoTotal, entrega], type: QueryTypes.INSERT, transaction: t }
      );

      // 4. Insertar detalles y descontar stock
      for (const item of items) {
        await sequelize.query(
          "INSERT INTO ventas_detalle (venta_id, producto_id, cantidad, precio_unitario, subtotal) VALUES (?, ?, ?, ?, ?)",
          { replacements: [ventaId, item.id, item.cantidad, item.precio, item.cantidad * item.precio], type: QueryTypes.INSERT, transaction: t }
        );

        // Solo descuenta si alcanza: el stock nunca queda negativo
        const [, cambiados] = await sequelize.query(
          "UPDATE productos SET stock = stock - ? WHERE id = ? AND stock >= ?",
          { replacements: [item.cantidad, item.id, item.cantidad], type: QueryTypes.UPDATE, transaction: t }
        );
        if (cambiados !== 1) throw new AppError('Stock insuficiente: otro pedido se llevó las últimas unidades.');
      }

      await t.commit();
      require('../services/stockService').revisar(); // ¿algún producto llegó a su mínimo? (no se espera)
      return { montoTotal, pagoId, ventaId, items };
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  // Pedidos de la página web pendientes de entrega (y los entregados en los últimos 7 días)
  async pedidosWeb() {
    return await sequelize.query(
      `SELECT v.id, v.fecha_venta, v.total, v.entrega, v.entregado_en, v.recordatorio_en, DATEDIFF(NOW(), v.fecha_venta) AS dias, p.id AS pago_id, p.comprobante, p.estado AS estado_pago,
              c.nombre AS cliente, c.documento, c.telefono, u.nombre AS entregado_por,
              (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' × ', pr.nombre) SEPARATOR ', ') FROM ventas_detalle d JOIN productos pr ON pr.id = d.producto_id WHERE d.venta_id = v.id) AS productos
       FROM ventas v JOIN pagos p ON p.id = v.pago_id JOIN clientes c ON c.id = v.cliente_id
       LEFT JOIN usuarios u ON u.id = v.entregado_por
       WHERE (v.entrega = 'Por recoger' AND p.estado = 'Pagado') OR (v.entrega = 'Entregado' AND v.entregado_en >= NOW() - INTERVAL 7 DAY)
       ORDER BY v.entrega = 'Entregado', v.fecha_venta`,
      { type: QueryTypes.SELECT }
    );
  }

  async marcarEntregado(ventaId, usuarioId) {
    const [r] = await sequelize.query(
      `UPDATE ventas v JOIN pagos p ON p.id = v.pago_id SET v.entrega = 'Entregado', v.entregado_en = NOW(), v.entregado_por = ?
       WHERE v.id = ? AND v.entrega = 'Por recoger' AND p.estado = 'Pagado'`,
      { replacements: [usuarioId, ventaId] }
    );
    return r.affectedRows > 0;
  }

  async obtenerMisCompras(cliente_id) {
    return await sequelize.query(
      "SELECT v.id, v.fecha_venta, v.total, p.concepto, p.estado FROM ventas v JOIN pagos p ON v.pago_id = p.id WHERE v.cliente_id = ? ORDER BY v.fecha_venta DESC",
      { replacements: [cliente_id], type: QueryTypes.SELECT }
    );
  }
}
module.exports = new VentaRepository();
