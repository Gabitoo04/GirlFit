// =============================================
// GIRL FIT - Rendición de los repartidores
// =============================================
// Cuando la clienta paga al recibir (contraentrega), el repartidor del gimnasio cobra con efectivo, Yape/Plin o
// tarjeta (POS). Yape/Plin y tarjeta ya llegan a la cuenta del gimnasio; el efectivo lo tiene él hasta que lo
// entrega en recepción ("rendición"). pagos.repartidor_id = quién lo cobró; pagos.rendicion_id = en qué rendición
// quedó. El repartidor rinde el mismo día, antes del cierre: la caja no se cierra con efectivo sin rendir y suma lo
// contado en la rendición (cajaService).
// El repartidor rinde todo el efectivo cobrado: lo que el gimnasio le paga por sus envíos se anota aparte como gasto.
// Recepción cuenta el efectivo y pulsa "Recibir rendición"; si no cuadra, explica la diferencia.
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal, FECHA } = require('../utils/constantes');
const { PAGOS_POR_METODO } = require('../utils/pagoPartes');
const validar = require('../utils/validar');

const redondear = (n) => Math.round(Number(n || 0) * 100) / 100;
const avisar = () => require('../sockets/web').avisarWeb(['delivery', 'caja']);
// Montos por medio de un grupo de pagos (pm = PAGOS_POR_METODO: un pago en partes cuenta en cada método)
const SUMAS = `
  COALESCE(SUM(IF(pm.metodo_pago IN ('Yape', 'Plin', 'Transferencia'), pm.monto, 0)), 0) AS yape_plin,
  COALESCE(SUM(IF(pm.metodo_pago = 'Tarjeta', pm.monto, 0)), 0) AS tarjeta,
  COALESCE(SUM(IF(pm.metodo_pago = 'Efectivo', pm.monto, 0)), 0) AS efectivo`;
const numeros = (f) => ({ yape_plin: redondear(f.yape_plin), tarjeta: redondear(f.tarjeta), efectivo: redondear(f.efectivo) });

// Lo que cada repartidor cobró y aún no rinde
async function pendientes({ repartidorId = null } = {}) {
  const [filas] = await pool.query(
    `SELECT r.id AS repartidor_id, CONCAT(r.nombres, ' ', r.apellidos) AS repartidor, r.celular, r.estado,
            COUNT(DISTINCT pm.id) AS pedidos, MIN(pm.fecha_pago) AS desde, ${SUMAS}
       FROM ${PAGOS_POR_METODO} pm JOIN repartidores r ON r.id = pm.repartidor_id
      WHERE pm.estado = 'Pagado' AND pm.rendicion_id IS NULL ${repartidorId ? 'AND r.id = ?' : ''}
      GROUP BY r.id ORDER BY efectivo DESC, r.nombres`, repartidorId ? [repartidorId] : []);
  return filas.map(f => ({ repartidor_id: f.repartidor_id, repartidor: f.repartidor, celular: f.celular, estado: f.estado,
    pedidos: Number(f.pedidos), desde: f.desde, ...numeros(f) }));
}

// Pedidos de un repartidor (sin rendir, de una rendición o de un día): cada uno con lo cobrado por medio
async function pedidosDe(where, params) {
  const [filas] = await pool.query(
    `SELECT v.id, c.nombre AS cliente, v.distrito_envio, v.total, v.contraentrega, p.metodo_pago, p.rendicion_id,
            DATE_FORMAT(v.entregado_en, '%Y-%m-%d %H:%i') AS entregado_en, f.venta_id IS NOT NULL AS tiene_foto,
            p.repartidor_id IS NOT NULL AS cobrado, ${SUMAS}
       FROM ventas v JOIN pagos p ON p.id = v.pago_id JOIN clientes c ON c.id = v.cliente_id
       LEFT JOIN fotos_entrega f ON f.venta_id = v.id
       LEFT JOIN ${PAGOS_POR_METODO} pm ON pm.id = p.id AND pm.repartidor_id IS NOT NULL
      WHERE p.estado <> 'Cancelado' AND ${where}
      GROUP BY v.id ORDER BY v.entregado_en, v.id`, params);
  return filas.map(f => ({ id: f.id, cliente: f.cliente, distrito: f.distrito_envio, total: Number(f.total), contraentrega: !!f.contraentrega,
    metodo_pago: f.cobrado ? f.metodo_pago : null, rendido: !!f.rendicion_id, entregado_en: f.entregado_en, tiene_foto: !!f.tiene_foto, ...numeros(f) }));
}

async function pendienteDe(repartidorId) {
  const r = await repartidor(repartidorId);
  const [resumen] = await pendientes({ repartidorId: r.id });
  return {
    repartidor: { id: r.id, nombre: r.nombre },
    resumen: resumen || { pedidos: 0, yape_plin: 0, tarjeta: 0, efectivo: 0 },
    pedidos: await pedidosDe('p.repartidor_id = ? AND p.rendicion_id IS NULL AND p.estado = ?', [r.id, 'Pagado'])
  };
}

async function repartidor(id) {
  const [[r]] = await pool.query("SELECT id, CONCAT(nombres, ' ', apellidos) AS nombre FROM repartidores WHERE id = ?", [Number(id) || 0]);
  if (!r) throw new AppError('No encontramos a ese repartidor.', 404);
  return r;
}

// Recepción recibe el efectivo: todo lo pendiente del repartidor queda en esta rendición
async function rendir(repartidorId, { efectivo_recibido, observaciones } = {}, usuarioId) {
  const caja = require('./cajaService');
  const hoy = await caja.cajaAbiertaHoy('recibir rendiciones de repartidores (se suman a la caja de hoy)');
  const r = await repartidor(repartidorId);
  if (efectivo_recibido === '' || efectivo_recibido == null) throw new AppError('Indica cuánto efectivo te entregó (0 o más).');
  const recibido = redondear(validar.monto(efectivo_recibido, { campo: 'El efectivo recibido', min: 0, permiteMin: true, max: 100000 }));
  const obs = String(observaciones || '').trim().slice(0, 500);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // Se bloquean los pagos pendientes: si mientras tanto entrega otro pedido, entra en la próxima rendición
    const [pagos] = await conn.query(
      "SELECT id FROM pagos WHERE repartidor_id = ? AND rendicion_id IS NULL AND estado = 'Pagado' FOR UPDATE", [r.id]);
    if (!pagos.length) throw new AppError(`${r.nombre} no tiene cobros pendientes de rendir.`, 409);
    const ids = pagos.map(p => p.id);
    const [[s]] = await conn.query(`SELECT ${SUMAS} FROM ${PAGOS_POR_METODO} pm WHERE pm.id IN (?)`, [ids]);
    const n = numeros(s);
    const diferencia = redondear(recibido - n.efectivo);
    if (diferencia !== 0 && (validar.textoLibre(obs, { campo: 'El motivo de la diferencia', max: 500 }) || '').length < 5) {
      throw new AppError(`Debía entregar S/ ${n.efectivo.toFixed(2)} en efectivo y anotaste S/ ${recibido.toFixed(2)}: explica la diferencia en observaciones.`);
    }
    const [ins] = await conn.query(
      `INSERT INTO rendiciones_repartidor (repartidor_id, fecha, pedidos, yape_plin, tarjeta, efectivo_esperado, efectivo_recibido, diferencia, observaciones, recibido_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.id, hoy, ids.length, n.yape_plin, n.tarjeta, n.efectivo, recibido, diferencia, obs || null, usuarioId]);
    await conn.query('UPDATE pagos SET rendicion_id = ? WHERE id IN (?)', [ins.insertId, ids]);
    await conn.commit();
    avisar();
    return { id: ins.insertId, repartidor: r.nombre, fecha: hoy, pedidos: ids.length, ...n, recibido, diferencia };
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

// Historial por día y repartidor: cuántos pedidos entregó, cuánto cobró por medio y cuánto debe aún
async function historial({ desde, hasta, repartidor_id } = {}) {
  const hoy = fechaLocal();
  hasta = hasta || hoy;
  if (!desde) { const d = new Date(`${hasta}T12:00:00`); d.setDate(d.getDate() - 13); desde = d.toISOString().slice(0, 10); }
  for (const f of [desde, hasta]) if (FECHA.test(f) && f > hoy) throw new AppError('La fecha no puede ser futura.');
  desde = validar.fecha(desde, { campo: 'Desde', tipo: 'filtro' });
  hasta = validar.fecha(hasta, { campo: 'Hasta', tipo: 'filtro' });
  if (desde > hasta) throw new AppError('"Desde" no puede ser después de "Hasta".');
  const params = [desde, hasta];
  let extra = '';
  if (repartidor_id) { extra = 'AND v.repartidor_id = ?'; params.push(Number(repartidor_id) || 0); }
  const [filas] = await pool.query(
    `SELECT DATE_FORMAT(v.entregado_en, '%Y-%m-%d') AS dia, v.repartidor_id, CONCAT(r.nombres, ' ', r.apellidos) AS repartidor,
            COUNT(DISTINCT v.id) AS entregados, ${SUMAS},
            COALESCE(SUM(IF(pm.metodo_pago = 'Efectivo' AND pm.rendicion_id IS NULL, pm.monto, 0)), 0) AS debe
       FROM ventas v JOIN pagos p ON p.id = v.pago_id JOIN repartidores r ON r.id = v.repartidor_id
       LEFT JOIN ${PAGOS_POR_METODO} pm ON pm.id = p.id AND pm.repartidor_id IS NOT NULL AND pm.estado = 'Pagado'
      WHERE v.tipo_entrega = 'Delivery' AND v.entrega = 'Entregado' AND p.estado <> 'Cancelado'
        AND v.entregado_en >= ? AND v.entregado_en < (? + INTERVAL 1 DAY) ${extra}
      GROUP BY dia, v.repartidor_id ORDER BY dia DESC, repartidor`, params);
  const [rendiciones] = await pool.query(
    `SELECT x.id, DATE_FORMAT(x.fecha, '%Y-%m-%d') AS fecha, DATE_FORMAT(x.creado_en, '%H:%i') AS hora, x.repartidor_id,
            CONCAT(r.nombres, ' ', r.apellidos) AS repartidor, x.pedidos, x.yape_plin, x.tarjeta, x.efectivo_esperado, x.efectivo_recibido,
            x.diferencia, x.observaciones, u.nombre AS recibido_por
       FROM rendiciones_repartidor x JOIN repartidores r ON r.id = x.repartidor_id LEFT JOIN usuarios u ON u.id = x.recibido_por
      WHERE x.fecha >= ? AND x.fecha <= ? ${repartidor_id ? 'AND x.repartidor_id = ?' : ''}
      ORDER BY x.id DESC`, params);
  const dinero = ['yape_plin', 'tarjeta', 'efectivo_esperado', 'efectivo_recibido', 'diferencia'];
  return {
    desde, hasta,
    dias: filas.map(f => ({ dia: f.dia, repartidor_id: f.repartidor_id, repartidor: f.repartidor, entregados: Number(f.entregados), ...numeros(f), debe: redondear(f.debe) })),
    rendiciones: rendiciones.map(x => { const o = { ...x }; dinero.forEach(k => { o[k] = redondear(x[k]); }); return o; })
  };
}

// Detalle de un día de un repartidor (los pedidos que entregó)
async function dia(repartidorId, fecha) {
  const r = await repartidor(repartidorId);
  fecha = validar.fecha(fecha, { campo: 'La fecha', tipo: 'filtro' });
  return { repartidor: r, fecha,
    pedidos: await pedidosDe("v.repartidor_id = ? AND v.entrega = 'Entregado' AND v.entregado_en >= ? AND v.entregado_en < (? + INTERVAL 1 DAY)", [r.id, fecha, fecha]) };
}

// Detalle de una rendición
async function detalle(id) {
  const [[x]] = await pool.query('SELECT id, repartidor_id FROM rendiciones_repartidor WHERE id = ?', [Number(id) || 0]);
  if (!x) throw new AppError('No encontramos esa rendición.', 404);
  return { id: x.id, pedidos: await pedidosDe('p.rendicion_id = ?', [x.id]) };
}

// Portal del repartidor: lo que cobró y aún no rinde, y lo de hoy
async function resumenRepartidor(repartidorId) {
  const [pend] = await pendientes({ repartidorId });
  const [[hoy]] = await pool.query(
    `SELECT COUNT(DISTINCT v.id) AS entregados, ${SUMAS}
       FROM ventas v JOIN pagos p ON p.id = v.pago_id
       LEFT JOIN ${PAGOS_POR_METODO} pm ON pm.id = p.id AND pm.repartidor_id IS NOT NULL AND pm.estado = 'Pagado'
      WHERE v.repartidor_id = ? AND v.entrega = 'Entregado' AND p.estado <> 'Cancelado' AND DATE(v.entregado_en) = CURDATE()`, [repartidorId]);
  return {
    hoy: { entregados: Number(hoy.entregados) || 0, ...numeros(hoy) },
    por_rendir: pend ? { pedidos: pend.pedidos, ...numeros(pend) } : { pedidos: 0, yape_plin: 0, tarjeta: 0, efectivo: 0 }
  };
}

const { conCandado } = require('../utils/candado');
module.exports = {
  pendientes, pendienteDe, historial, dia, detalle, resumenRepartidor,
  rendir: (...a) => conCandado('caja', () => rendir(...a))
};
