// =============================================
// GIRL FIT - Tienda online: todos los pedidos de la página web y la app
// =============================================
// Pedido del docente: una parte del panel solo para la tienda online. Aquí, todos los pedidos online del período
// (recojo en el gimnasio o delivery; pagados en línea o al recibir) con su resumen. Los de la tienda en el local
// (venta en recepción, entrega 'Inmediata') no entran. Los anulados se listan pero no suman.
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal, sumarDias } = require('../utils/constantes');
const { detalleMetodo } = require('../utils/pagoPartes');

const POR_PAGINA = 10;

function filtros(q) {
  const hasta = q.hasta || fechaLocal();
  const desde = q.desde || sumarDias(hasta, -6);
  const { fecha } = require('../utils/validar');
  fecha(desde, { campo: 'La fecha "desde"', tipo: 'filtro' });
  fecha(hasta, { campo: 'La fecha "hasta"', tipo: 'filtro' });
  if (desde > hasta) throw new AppError('La fecha "desde" no puede ser posterior a "hasta".');
  const condiciones = ["v.entrega <> 'Inmediata'", 'v.fecha_venta >= ?', 'v.fecha_venta < (? + INTERVAL 1 DAY)'];
  const params = [desde, hasta];
  if (q.tipo === 'Recojo' || q.tipo === 'Delivery') { condiciones.push('v.tipo_entrega = ?'); params.push(q.tipo); }
  if (q.pago === 'linea') condiciones.push('v.contraentrega = 0');
  if (q.pago === 'recibir') condiciones.push('v.contraentrega = 1');
  const texto = String(q.buscar || q.q || '').trim().slice(0, 60);
  if (texto) {
    condiciones.push('(c.nombre LIKE ? OR c.documento LIKE ? OR p.comprobante LIKE ? OR v.id = ?)');
    params.push(`%${texto}%`, `${texto}%`, `%${texto}%`, Number(texto.replace(/\D/g, '')) || 0);
  }
  return { desde, hasta, where: `FROM ventas v JOIN pagos p ON p.id = v.pago_id JOIN clientes c ON c.id = v.cliente_id WHERE ${condiciones.join(' AND ')}`, params };
}

async function pedidos(q = {}) {
  const { desde, hasta, where, params } = filtros(q);
  const pagina = Math.max(1, parseInt(q.pagina, 10) || 1);
  const [[r]] = await pool.query(
    `SELECT COUNT(*) AS todos, SUM(p.estado <> 'Cancelado') AS pedidos, SUM(p.estado = 'Cancelado') AS anulados,
            COALESCE(SUM(IF(p.estado <> 'Cancelado', v.total, 0)), 0) AS vendido,
            COALESCE(SUM(IF(p.estado = 'Pagado', v.total, 0)), 0) AS cobrado,
            COALESCE(SUM(IF(p.estado = 'Pendiente' AND v.contraentrega = 1, v.total, 0)), 0) AS por_cobrar,
            SUM(p.estado <> 'Cancelado' AND v.tipo_entrega = 'Recojo') AS recojo_n, COALESCE(SUM(IF(p.estado <> 'Cancelado' AND v.tipo_entrega = 'Recojo', v.total, 0)), 0) AS recojo_monto,
            SUM(p.estado <> 'Cancelado' AND v.tipo_entrega = 'Delivery') AS delivery_n, COALESCE(SUM(IF(p.estado <> 'Cancelado' AND v.tipo_entrega = 'Delivery', v.total, 0)), 0) AS delivery_monto,
            SUM(p.estado <> 'Cancelado' AND v.contraentrega = 0) AS linea_n, COALESCE(SUM(IF(p.estado <> 'Cancelado' AND v.contraentrega = 0, v.total, 0)), 0) AS linea_monto,
            SUM(p.estado <> 'Cancelado' AND v.contraentrega = 1) AS recibir_n, COALESCE(SUM(IF(p.estado <> 'Cancelado' AND v.contraentrega = 1, v.total, 0)), 0) AS recibir_monto
       ${where}`, params);
  const [filas] = await pool.query(
    `SELECT v.id, DATE_FORMAT(v.fecha_venta, '%Y-%m-%d %H:%i') AS fecha, p.comprobante, c.nombre AS cliente, c.documento,
            v.tipo_entrega, v.entrega, v.contraentrega, v.total, v.costo_envio, v.distrito_envio, v.repartidor,
            p.estado AS estado_pago, p.metodo_pago, ${detalleMetodo('p')} AS metodo_detalle, p.anulado_motivo,
            DATE_FORMAT(v.entregado_en, '%Y-%m-%d %H:%i') AS entregado_en,
            (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' × ', pr.nombre) ORDER BY d.id SEPARATOR ', ') FROM ventas_detalle d JOIN productos pr ON pr.id = d.producto_id WHERE d.venta_id = v.id) AS productos
       ${where} ORDER BY v.fecha_venta DESC, v.id DESC LIMIT ? OFFSET ?`, [...params, POR_PAGINA, (pagina - 1) * POR_PAGINA]);
  const n = (x) => Number(x) || 0;
  const s = (x) => Math.round(Number(x || 0) * 100) / 100;
  return {
    desde, hasta, pagina, paginas: Math.max(1, Math.ceil(n(r.todos) / POR_PAGINA)), total: n(r.todos), por_pagina: POR_PAGINA,
    resumen: {
      pedidos: n(r.pedidos), anulados: n(r.anulados), vendido: s(r.vendido), cobrado: s(r.cobrado), por_cobrar: s(r.por_cobrar),
      recojo: { n: n(r.recojo_n), monto: s(r.recojo_monto) }, delivery: { n: n(r.delivery_n), monto: s(r.delivery_monto) },
      en_linea: { n: n(r.linea_n), monto: s(r.linea_monto) }, al_recibir: { n: n(r.recibir_n), monto: s(r.recibir_monto) }
    },
    filas: filas.map(f => ({ ...f, total: Number(f.total), costo_envio: Number(f.costo_envio), contraentrega: !!f.contraentrega }))
  };
}

module.exports = { pedidos };
