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

// Recepción recibe el efectivo: todo lo pendiente del repartidor queda en esta rendición. Puede rendir una parte por
// Yape/Plin a la cuenta del gimnasio (yape_recibido + número de operación): cuadra con efectivo + Yape/Plin, pero a la
// caja física solo entra el efectivo.
async function rendir(repartidorId, { efectivo_recibido, yape_recibido, yape_operacion, observaciones } = {}, usuarioId) {
  const caja = require('./cajaService');
  const hoy = await caja.cajaAbiertaHoy('recibir rendiciones de repartidores (se suman a la caja de hoy)');
  const r = await repartidor(repartidorId);
  if (efectivo_recibido === '' || efectivo_recibido == null) throw new AppError('Indica cuánto efectivo te entregó (0 o más).');
  const recibido = redondear(validar.monto(efectivo_recibido, { campo: 'El efectivo recibido', min: 0, permiteMin: true, max: 100000 }));
  const porYape = yape_recibido === '' || yape_recibido == null ? 0
    : redondear(validar.monto(yape_recibido, { campo: 'Lo rendido por Yape/Plin', min: 0, permiteMin: true, max: 100000 }));
  const operacionYape = porYape > 0 ? String(yape_operacion || '').replace(/[\s-]/g, '') : null;
  if (porYape > 0 && (!/^\d{6,12}$/.test(operacionYape) || /^(.)\1+$/.test(operacionYape))) {
    throw new AppError('Escribe el número de operación del Yape/Plin que te hizo el repartidor (solo números, de 6 a 12).');
  }
  if (operacionYape) {
    const [[ya]] = await pool.query('SELECT id FROM rendiciones_repartidor WHERE yape_operacion = ? LIMIT 1', [operacionYape]);
    if (ya) throw new AppError('Ese número de operación ya se usó en otra rendición. Revisa el comprobante del repartidor.', 409);
  }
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
    const diferencia = redondear(recibido + porYape - n.efectivo);
    if (diferencia !== 0 && (validar.textoLibre(obs, { campo: 'El motivo de la diferencia', max: 500 }) || '').length < 5) {
      const anotado = porYape > 0 ? `S/ ${(recibido + porYape).toFixed(2)} (efectivo S/ ${recibido.toFixed(2)} + Yape/Plin S/ ${porYape.toFixed(2)})` : `S/ ${recibido.toFixed(2)}`;
      throw new AppError(`Debía rendir S/ ${n.efectivo.toFixed(2)} y anotaste ${anotado}: explica la diferencia en observaciones.`);
    }
    const [ins] = await conn.query(
      `INSERT INTO rendiciones_repartidor (repartidor_id, fecha, pedidos, yape_plin, tarjeta, efectivo_esperado, efectivo_recibido, yape_recibido, yape_operacion, diferencia, observaciones, recibido_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.id, hoy, ids.length, n.yape_plin, n.tarjeta, n.efectivo, recibido, porYape, operacionYape, diferencia, obs || null, usuarioId]);
    await conn.query('UPDATE pagos SET rendicion_id = ? WHERE id IN (?)', [ins.insertId, ids]);
    await conn.commit();
    avisar();
    return { id: ins.insertId, repartidor: r.nombre, fecha: hoy, pedidos: ids.length, ...n, recibido, yape_recibido: porYape, diferencia };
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
            x.yape_recibido, x.yape_operacion, x.diferencia, x.observaciones, u.nombre AS recibido_por
       FROM rendiciones_repartidor x JOIN repartidores r ON r.id = x.repartidor_id LEFT JOIN usuarios u ON u.id = x.recibido_por
      WHERE x.fecha >= ? AND x.fecha <= ? ${repartidor_id ? 'AND x.repartidor_id = ?' : ''}
      ORDER BY x.id DESC`, params);
  const dinero = ['yape_plin', 'tarjeta', 'efectivo_esperado', 'efectivo_recibido', 'yape_recibido', 'diferencia'];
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

// Panel → Delivery → Historial: todo lo de un repartidor en un período, sin entrar a su portal.
// Resumen (entregas, valor de lo que llevó, promedio por día, cobrado por medio, lo que debe y lo que lleva ahora),
// entregas por día y la lista de pedidos de 10 en 10 (con búsqueda por N.º, clienta o distrito).
const POR_PAGINA = 10;
async function historialRepartidor(repartidorId, { desde, hasta, pagina = 1, buscar = '' } = {}) {
  const r = await repartidor(repartidorId);
  const hoy = fechaLocal();
  hasta = hasta || hoy;
  desde = desde || hasta;
  for (const f of [desde, hasta]) if (FECHA.test(f) && f > hoy) throw new AppError('La fecha no puede ser futura.');
  desde = validar.fecha(desde, { campo: 'Desde', tipo: 'filtro' });
  hasta = validar.fecha(hasta, { campo: 'Hasta', tipo: 'filtro' });
  if (desde > hasta) throw new AppError('"Desde" no puede ser después de "Hasta".');
  const pag = Math.max(1, Math.min(10000, parseInt(pagina, 10) || 1));
  const base = `FROM ventas v JOIN pagos p ON p.id = v.pago_id
       LEFT JOIN ${PAGOS_POR_METODO} pm ON pm.id = p.id AND pm.repartidor_id IS NOT NULL AND pm.estado = 'Pagado'
      WHERE v.repartidor_id = ? AND v.tipo_entrega = 'Delivery' AND v.entrega = 'Entregado' AND p.estado <> 'Cancelado'
        AND v.entregado_en >= ? AND v.entregado_en < (? + INTERVAL 1 DAY)`;
  const params = [r.id, desde, hasta];
  // El total de cada venta se suma una sola vez aunque el pago sea en partes (MAX por venta)
  const [dias] = await pool.query(
    `SELECT dia, COUNT(*) entregas, SUM(total) valor, SUM(yape_plin) yape_plin, SUM(tarjeta) tarjeta, SUM(efectivo) efectivo,
            MIN(primera) primera, MAX(ultima) ultima
       FROM (SELECT v.id, DATE_FORMAT(v.entregado_en, '%Y-%m-%d') dia, MAX(v.total) total, ${SUMAS},
                    DATE_FORMAT(MIN(v.entregado_en), '%H:%i') primera, DATE_FORMAT(MAX(v.entregado_en), '%H:%i') ultima
               ${base} GROUP BY v.id) x
      GROUP BY dia ORDER BY dia DESC`, params);
  const [[deuda]] = await pool.query(
    `SELECT COALESCE(SUM(pm.monto), 0) debe FROM ${PAGOS_POR_METODO} pm
      WHERE pm.repartidor_id = ? AND pm.estado = 'Pagado' AND pm.metodo_pago = 'Efectivo' AND pm.rendicion_id IS NULL`, [r.id]);
  const [[ahora]] = await pool.query(
    `SELECT SUM(v.entrega = 'En camino') en_camino, COALESCE(SUM(IF(v.entrega = 'En camino', v.total, 0)), 0) valor_en_camino,
            SUM(v.entrega = 'Por enviar') por_recoger
       FROM ventas v JOIN pagos p ON p.id = v.pago_id
      WHERE v.repartidor_id = ? AND v.tipo_entrega = 'Delivery' AND v.entrega IN ('Por enviar', 'En camino') AND p.estado <> 'Cancelado'`, [r.id]);
  // Lista de pedidos del período
  const t = String(buscar || '').trim().slice(0, 60);
  let filtro = '';
  const paramsLista = [...params];
  if (t) {
    filtro = ' AND (CAST(v.id AS CHAR) = ? OR c.nombre LIKE ? OR v.distrito_envio LIKE ? OR v.direccion_envio LIKE ?)';
    paramsLista.push(t.replace(/^#/, ''), `%${t}%`, `%${t}%`, `%${t}%`);
  }
  const lista = `FROM ventas v JOIN pagos p ON p.id = v.pago_id JOIN clientes c ON c.id = v.cliente_id
      WHERE v.repartidor_id = ? AND v.tipo_entrega = 'Delivery' AND v.entrega = 'Entregado' AND p.estado <> 'Cancelado'
        AND v.entregado_en >= ? AND v.entregado_en < (? + INTERVAL 1 DAY)${filtro}`;
  const [[{ cantidad }]] = await pool.query(`SELECT COUNT(*) cantidad ${lista}`, paramsLista);
  const [pedidosPag] = await pool.query(
    `SELECT v.id, c.nombre AS cliente, v.distrito_envio AS distrito, v.direccion_envio AS direccion, v.total, v.costo_envio, v.contraentrega,
            IF(p.repartidor_id IS NULL, NULL, p.metodo_pago) AS metodo_pago, p.rendicion_id IS NOT NULL AS rendido,
            DATE_FORMAT(v.enviado_en, '%Y-%m-%d %H:%i') AS salio, DATE_FORMAT(v.entregado_en, '%Y-%m-%d %H:%i') AS entregado_en,
            TIMESTAMPDIFF(MINUTE, v.enviado_en, v.entregado_en) AS minutos,
            TIMESTAMPDIFF(MINUTE, v.fecha_venta, v.entregado_en) AS minutos_total,
            EXISTS (SELECT 1 FROM fotos_entrega f WHERE f.venta_id = v.id) AS tiene_foto,
            (SELECT GROUP_CONCAT(CONCAT(d.cantidad, ' × ', pr.nombre) ORDER BY d.id SEPARATOR ', ') FROM ventas_detalle d JOIN productos pr ON pr.id = d.producto_id WHERE d.venta_id = v.id) AS productos
       ${lista} ORDER BY v.entregado_en DESC, v.id DESC LIMIT ? OFFSET ?`, [...paramsLista, POR_PAGINA, (pag - 1) * POR_PAGINA]);
  const [[tiempo]] = await pool.query(
    `SELECT AVG(TIMESTAMPDIFF(MINUTE, v.enviado_en, v.entregado_en)) minutos FROM ventas v JOIN pagos p ON p.id = v.pago_id
      WHERE v.repartidor_id = ? AND v.tipo_entrega = 'Delivery' AND v.entrega = 'Entregado' AND p.estado <> 'Cancelado' AND v.enviado_en IS NOT NULL
        AND v.entregado_en >= ? AND v.entregado_en < (? + INTERVAL 1 DAY)`, params);

  const n = (x) => Number(x) || 0;
  const diasLimpios = dias.map(d => ({ dia: d.dia, entregas: n(d.entregas), valor: redondear(d.valor), ...numeros(d), primera: d.primera, ultima: d.ultima }));
  const entregas = diasLimpios.reduce((s, d) => s + d.entregas, 0);
  const valor = redondear(diasLimpios.reduce((s, d) => s + d.valor, 0));
  const suma = (k) => redondear(diasLimpios.reduce((s, d) => s + d[k], 0));
  return {
    repartidor: r, desde, hasta,
    resumen: {
      entregas, valor, dias_trabajados: diasLimpios.length,
      promedio_dia: diasLimpios.length ? Math.round(entregas * 10 / diasLimpios.length) / 10 : 0,
      ticket_promedio: entregas ? redondear(valor / entregas) : 0,
      minutos_promedio: tiempo.minutos === null ? null : Math.round(Number(tiempo.minutos)),
      yape_plin: suma('yape_plin'), tarjeta: suma('tarjeta'), efectivo: suma('efectivo'),
      debe: redondear(deuda.debe),
      en_camino: n(ahora.en_camino), valor_en_camino: redondear(ahora.valor_en_camino), por_recoger: n(ahora.por_recoger)
    },
    dias: diasLimpios,
    pedidos: pedidosPag.map(f => ({ ...f, total: Number(f.total), costo_envio: Number(f.costo_envio), contraentrega: !!f.contraentrega, rendido: !!f.rendido, tiene_foto: !!f.tiene_foto })),
    pagina: pag, paginas: Math.max(1, Math.ceil(n(cantidad) / POR_PAGINA)), cantidad: n(cantidad)
  };
}

const { conCandado } = require('../utils/candado');
module.exports = {
  pendientes, pendienteDe, historial, dia, detalle, resumenRepartidor, historialRepartidor,
  rendir: (...a) => conCandado('caja', () => rendir(...a))
};
