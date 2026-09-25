const { sequelize } = require('../models');
const { QueryTypes } = require('sequelize');

class VentaRepository {
  async ejecutarVenta(cliente_id, montoTotal, carrito, comprobante) {
    const t = await sequelize.transaction();
    try {
      // 1. Insertar en pagos
      const [pagoResult] = await sequelize.query(
        "INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, estado, comprobante) VALUES (?, ?, ?, ?, ?, ?)",
        { replacements: [cliente_id, 'Compra Tienda', montoTotal, 'Efectivo', 'Pagado', comprobante || null], type: QueryTypes.INSERT, transaction: t }
      );

      // 2. Insertar en ventas
      const [ventaResult] = await sequelize.query(
        "INSERT INTO ventas (cliente_id, pago_id, total, estado) VALUES (?, ?, ?, ?)",
        { replacements: [cliente_id, pagoResult, montoTotal, 'Completada'], type: QueryTypes.INSERT, transaction: t }
      );

      // 3. Insertar detalles y descontar stock
      for (const item of carrito) {
        await sequelize.query(
          "INSERT INTO ventas_detalle (venta_id, producto_id, cantidad, precio_unitario, subtotal) VALUES (?, ?, ?, ?, ?)",
          { replacements: [ventaResult, item.id, item.cantidad, item.precio, item.cantidad * item.precio], type: QueryTypes.INSERT, transaction: t }
        );
        
        // Descontar stock
        await sequelize.query(
          "UPDATE productos SET stock = stock - ? WHERE id = ?",
          { replacements: [item.cantidad, item.id], type: QueryTypes.UPDATE, transaction: t }
        );
      }

      await t.commit();
      return true;
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  async obtenerMisCompras(cliente_id) {
    return await sequelize.query(
      "SELECT v.id, v.fecha_venta, v.total, p.concepto, p.estado FROM ventas v JOIN pagos p ON v.pago_id = p.id WHERE v.cliente_id = ? ORDER BY v.fecha_venta DESC",
      { replacements: [cliente_id], type: QueryTypes.SELECT }
    );
  }
}
module.exports = new VentaRepository();