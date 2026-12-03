const { AppError } = require('../utils/errores');
const { precioVigente, precioParaSocia } = require('../utils/constantes');
const { sequelize } = require('../models');
const { QueryTypes } = require('sequelize');

// Une las líneas del mismo producto (el mismo producto en dos líneas se saltaba la revisión de stock)
function juntarLineas(carrito) {
  const porProducto = new Map();
  for (const item of carrito) {
    // Solo enteros escritos tal cual: antes "2abc" valía 2 y 1.5 valía 1 sin avisar
    const texto = String(item && item.cantidad !== undefined && item.cantidad !== null ? item.cantidad : '').trim();
    if (!/^\d{1,4}$/.test(texto)) throw new AppError('Cantidad inválida en el carrito: usa números enteros.');
    const cantidad = Number(texto);
    if (cantidad <= 0) throw new AppError('Cantidad inválida en el carrito.');
    const id = Number(item.id);
    if (!Number.isInteger(id) || id <= 0) throw new AppError('Producto inválido en el carrito.');
    porProducto.set(id, (porProducto.get(id) || 0) + cantidad);
  }
  return [...porProducto].map(([id, cantidad]) => ({ id, cantidad }));
}

// Socia = membresía vigente hoy (pedido del docente: el descuento de socias es solo para ellas; vencida o
// sin membresía paga el precio normal). Con la transacción de la venta si la hay.
async function esSocia(clienteId, transaction) {
  if (!clienteId) return false;
  const [fila] = await sequelize.query(
    `SELECT 1 AS si FROM clientes_membresias WHERE cliente_id = ? AND estado = 'Activa'
       AND fecha_inicio <= CURDATE() AND fecha_vencimiento >= CURDATE() LIMIT 1`,
    { replacements: [clienteId], type: QueryTypes.SELECT, transaction });
  return !!fila;
}

// Precio de una unidad para esta clienta y cuánto se le descontó por ser socia
function precioDe(producto, socia) {
  const normal = precioVigente(producto);
  const precio = socia ? precioParaSocia(producto) : normal;
  return { precio, descuento: Math.round((normal - precio) * 100) / 100 };
}

class VentaRepository {
  // Precios del carrito para esta clienta (con el descuento de socia si le toca), sin guardar nada.
  // { total, descuento, socia, lineas: [{ id, nombre, cantidad, precio, descuento }] }
  async cotizar(carrito, clienteId = null) {
    const socia = await esSocia(clienteId);
    let centimos = 0, centimosDescuento = 0;
    const lineas = [];
    for (const { id, cantidad } of juntarLineas(carrito)) {
      const [producto] = await sequelize.query(
        "SELECT id, nombre, precio, precio_oferta, oferta_hasta, descuento_socias, stock FROM productos WHERE id = ? AND estado = 'Activo'",
        { replacements: [id], type: QueryTypes.SELECT }
      );
      if (!producto) throw new AppError('Producto no disponible.');
      if (producto.stock < cantidad) throw new AppError(`Stock insuficiente para ${producto.nombre} (quedan ${producto.stock}).`);
      const { precio, descuento } = precioDe(producto, socia);
      centimos += Math.round(precio * 100) * cantidad;
      centimosDescuento += Math.round(descuento * 100) * cantidad;
      lineas.push({ id: producto.id, nombre: producto.nombre, cantidad, precio, base: Number(producto.precio), descuento, descuento_socias: Number(producto.descuento_socias) || 0 });
    }
    // Combos: si el carrito trae los productos de un combo, su descuento sale solo
    const combos = require('../services/combosService');
    const c = combos.aplicar(lineas, await combos.listar({ soloVigentes: true }));
    return { total: (centimos - Math.round(c.descuento * 100)) / 100, descuento: centimosDescuento / 100, socia, lineas,
      descuento_combos: c.descuento, combos: c.aplicados };
  }

  // Total del carrito con precios y stock de la BD (para cobrar en línea antes de registrar)
  async calcularTotal(carrito, clienteId = null) {
    return (await this.cotizar(carrito, clienteId)).total;
  }

  // envio (delivery): { direccion, distrito, referencia, celular, costo, contraentrega } — ver services/deliveryService.js.
  // Contraentrega: el pago queda Pendiente y se cobra al entregar (entra a la caja de ese día).
  async ejecutarVenta(cliente_id, carrito, metodo_pago, comprobante, usuarioId = null, canal = 'Presencial', entrega = 'Inmediata', partes = null, envio = null, operacion = null) {
    const t = await sequelize.transaction();
    try {
      // 1. Validar productos, precios y stock desde la BD (no confiar en el navegador)
      let centimos = 0;
      const items = [];
      const socia = await esSocia(cliente_id, t);
      for (const { id, cantidad } of juntarLineas(carrito)) {
        const [producto] = await sequelize.query(
          "SELECT id, nombre, precio, precio_oferta, oferta_hasta, descuento_socias, stock FROM productos WHERE id = ? AND estado = 'Activo' FOR UPDATE",
          { replacements: [id], type: QueryTypes.SELECT, transaction: t }
        );
        if (!producto) throw new AppError('Producto no disponible.');
        if (producto.stock < cantidad) throw new AppError(`Stock insuficiente para ${producto.nombre} (quedan ${producto.stock}).`);

        // Con la oferta vigente o, si es socia, con su descuento (el menor de los dos)
        const { precio, descuento } = precioDe(producto, socia);
        centimos += Math.round(precio * 100) * cantidad;
        items.push({ id: producto.id, cantidad, precio, base: Number(producto.precio), descuento });
      }
      // Combos (mismo cálculo que al cotizar): se descuentan del total y se reparten entre sus productos
      const combosService = require('../services/combosService');
      const combos = combosService.aplicar(items, await combosService.listar({ soloVigentes: true }));
      centimos -= Math.round(combos.descuento * 100);
      const subtotal = centimos / 100; // sumado en céntimos: sin decimales de más ni redondeos
      const costoEnvio = envio ? Number(envio.costo) || 0 : 0;
      const montoTotal = (centimos + Math.round(costoEnvio * 100)) / 100; // productos + envío
      const estadoPago = envio && envio.contraentrega ? 'Pendiente' : 'Pagado';

      // Pago en partes: las partes deben sumar justo el total calculado aquí (no el del navegador)
      const pagoPartes = require('../utils/pagoPartes');
      // Contraentrega: todavía no se cobra (el número de operación se anota al entregar)
      const cobro = await pagoPartes.metodoYPartes(metodo_pago, partes, montoTotal, { canal: estadoPago === 'Pagado' ? canal : 'Pendiente', operacion });

      // 2. Insertar en pagos
      const [pagoId] = await sequelize.query(
        "INSERT INTO pagos (cliente_id, concepto, monto, metodo_pago, canal, estado, comprobante, operacion, fecha_pago, registrado_por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)",
        { replacements: [cliente_id, envio ? 'Compra Tienda (delivery)' : 'Compra Tienda', montoTotal, metodo_pago, canal, estadoPago, comprobante || null, cobro.operacion, usuarioId], type: QueryTypes.INSERT, transaction: t }
      );

      // Misma numeración de Nota de Venta que inscripciones y renovaciones
      await sequelize.query(
        'UPDATE pagos SET comprobante = ? WHERE id = ? AND comprobante IS NULL',
        { replacements: [require('../services/configWebService').numeroNotaVenta(pagoId), pagoId], type: QueryTypes.UPDATE, transaction: t }
      );

      await pagoPartes.guardarPartes((sql, params) => sequelize.query(sql, { replacements: params, type: QueryTypes.INSERT, transaction: t }), pagoId, cobro.partes);

      // 3. Insertar en ventas
      const [ventaId] = await sequelize.query(
        `INSERT INTO ventas (cliente_id, pago_id, total, entrega, tipo_entrega, direccion_envio, distrito_envio, referencia_envio, celular_envio, destino_lat, destino_lng, costo_envio, descuento_combo, combos_texto, contraentrega, paga_con, clave_pedido)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        { replacements: [cliente_id, pagoId, montoTotal, envio ? 'Por enviar' : entrega, envio ? 'Delivery' : 'Recojo',
          envio ? envio.direccion : null, envio ? envio.distrito : null, envio ? envio.referencia : null, envio ? envio.celular : null,
          envio && envio.lat !== undefined ? envio.lat : null, envio && envio.lng !== undefined ? envio.lng : null,
          costoEnvio, combos.descuento, combosService.texto(combos.aplicados), envio && envio.contraentrega ? 1 : 0,
          // Paga con (vuelto): solo si alcanza para el total calculado aquí
          envio && envio.contraentrega && Number(envio.paga_con) > montoTotal ? Number(envio.paga_con) : null, envio && envio.clave ? envio.clave : null], type: QueryTypes.INSERT, transaction: t }
      );

      // 4. Insertar detalles y descontar stock
      for (const item of items) {
        await sequelize.query(
          "INSERT INTO ventas_detalle (venta_id, producto_id, cantidad, precio_unitario, subtotal, descuento_socia, descuento_combo) VALUES (?, ?, ?, ?, ?, ?, ?)",
          { replacements: [ventaId, item.id, item.cantidad, item.precio, Math.round(item.precio * 100) * item.cantidad / 100, Math.round(item.descuento * 100) * item.cantidad / 100,
            combos.porProducto.get(item.id) || 0], type: QueryTypes.INSERT, transaction: t }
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
      return { montoTotal, subtotal, costoEnvio, pagoId, ventaId, items, descuentoCombos: combos.descuento, combos: combos.aplicados };
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  // Pedidos de la página web pendientes (recojo o delivery) y los entregados en los últimos 7 días.
  // Un delivery contraentrega aparece aunque su pago esté Pendiente (se cobra al entregar).
  async pedidosWeb() {
    return await sequelize.query(
      `SELECT v.id, v.fecha_venta, v.total, v.entrega, v.tipo_entrega, v.direccion_envio, v.distrito_envio, v.referencia_envio, v.celular_envio,
              v.costo_envio, v.contraentrega, v.paga_con, v.repartidor, v.enviado_en, v.entregado_en, v.recordatorio_en,
              DATEDIFF(NOW(), v.fecha_venta) AS dias, p.id AS pago_id, p.comprobante, p.estado AS estado_pago, p.metodo_pago,
              c.nombre AS cliente, c.documento, c.telefono, u.nombre AS entregado_por,
              (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' × ', pr.nombre) SEPARATOR ', ') FROM ventas_detalle d JOIN productos pr ON pr.id = d.producto_id WHERE d.venta_id = v.id) AS productos
       FROM ventas v JOIN pagos p ON p.id = v.pago_id JOIN clientes c ON c.id = v.cliente_id
       LEFT JOIN usuarios u ON u.id = v.entregado_por
       WHERE (v.entrega IN ('Por recoger', 'Por enviar', 'En camino') AND (p.estado = 'Pagado' OR (v.contraentrega = 1 AND p.estado = 'Pendiente')))
          OR (v.entrega = 'Entregado' AND v.entregado_en >= NOW() - INTERVAL 7 DAY)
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
