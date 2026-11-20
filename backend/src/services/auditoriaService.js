// =============================================
// GIRL FIT - Auditoría: actividad de usuarios, verificación de pagos y monitor de caja
// =============================================
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { generarCSV } = require('../utils/csv');

const POR_PAGINA = 10;
const MAX_EXPORTAR = 10000;

function rangoFechas(f, columna, condiciones, params) {
  if (f.desde) {
    require('../utils/validar').fecha(f.desde, { campo: 'La fecha "desde"', tipo: 'filtro' });
    condiciones.push(`${columna} >= ?`); params.push(f.desde);
  }
  if (f.hasta) {
    require('../utils/validar').fecha(f.hasta, { campo: 'La fecha "hasta"', tipo: 'filtro' });
    condiciones.push(`${columna} < (? + INTERVAL 1 DAY)`); params.push(f.hasta);
  }
}

// ---------- Actividad de usuarios (bitácora) ----------
function filtrosActividad(f) {
  const condiciones = [], params = [];
  // Solo el sistema de gestión: el personal y lo automático (lo de la web o la app que llegó a anotarse no se muestra)
  condiciones.push("(b.usuario_id IS NOT NULL OR b.detalle LIKE '%\"actor\":\"Sistema%')");
  // usuario_id: un trabajador o "sistema" (lo automático)
  if (f.usuario_id === 'sistema') condiciones.push('b.usuario_id IS NULL');
  else if (f.usuario_id) { condiciones.push('b.usuario_id = ?'); params.push(Number(f.usuario_id)); }
  if (f.modulo) { condiciones.push('b.modulo = ?'); params.push(String(f.modulo)); }
  if (f.accion) { condiciones.push('b.accion = ?'); params.push(String(f.accion)); }
  if (f.texto) { condiciones.push('b.descripcion LIKE ?'); params.push(`%${String(f.texto).slice(0, 100)}%`); }
  rangoFechas(f, 'b.fecha', condiciones, params);
  return { where: condiciones.length ? 'WHERE ' + condiciones.join(' AND ') : '', params };
}

// Sin trabajador: se muestra quién fue (Sistema, clienta, repartidor, visitante) y se quita del detalle
function filaActividad(r) {
  let detalle = null;
  if (r.detalle) { try { detalle = JSON.parse(r.detalle); } catch (e) { detalle = r.detalle; } }
  let usuario = r.usuario;
  if (detalle && typeof detalle === 'object' && detalle.actor) {
    if (!usuario) usuario = detalle.actor;
    const { actor, ...resto } = detalle;
    detalle = Object.keys(resto).length ? resto : null;
  }
  return { ...r, detalle, usuario: usuario || 'Sistema (automático)', perfil: r.usuario ? r.perfil : null, automatico: !r.usuario_id && /^Sistema/.test(usuario || 'Sistema') };
}

async function listarActividad(f) {
  const { where, params } = filtrosActividad(f);
  const pagina = Math.max(1, parseInt(f.pagina, 10) || 1);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) total FROM bitacora b ${where}`, params);
  const [filas] = await pool.query(
    `SELECT b.id, b.fecha, b.usuario_id, u.nombre AS usuario, u.perfil, b.accion, b.modulo, b.entidad, b.entidad_id, b.descripcion, b.detalle, b.ip
     FROM bitacora b LEFT JOIN usuarios u ON u.id = b.usuario_id
     ${where} ORDER BY b.fecha DESC, b.id DESC LIMIT ? OFFSET ?`,
    [...params, POR_PAGINA, (pagina - 1) * POR_PAGINA]
  );
  return { total, pagina, porPagina: POR_PAGINA, filas: filas.map(filaActividad) };
}

async function opcionesFiltroActividad() {
  const [usuarios] = await pool.query('SELECT DISTINCT u.id, u.nombre FROM bitacora b JOIN usuarios u ON u.id = b.usuario_id ORDER BY u.nombre');
  usuarios.push({ id: 'sistema', nombre: 'Sistema (automático)' });
  const [modulos] = await pool.query('SELECT DISTINCT modulo FROM bitacora WHERE modulo IS NOT NULL ORDER BY modulo');
  const [acciones] = await pool.query('SELECT DISTINCT accion FROM bitacora ORDER BY accion');
  return { usuarios, modulos: modulos.map(m => m.modulo), acciones: acciones.map(a => a.accion) };
}

// Exportación a Excel (CSV) con los mismos filtros de la pantalla
async function exportarActividadCSV(f) {
  const { where, params } = filtrosActividad(f);
  const [filas] = await pool.query(
    `SELECT b.fecha, u.nombre AS usuario, b.modulo, b.accion, b.descripcion, b.detalle, b.ip
     FROM bitacora b LEFT JOIN usuarios u ON u.id = b.usuario_id
     ${where} ORDER BY b.fecha DESC, b.id DESC LIMIT ?`,
    [...params, MAX_EXPORTAR]
  );
  return generarCSV([
    ['Fecha', r => r.fecha], ['Usuario', r => r.usuario || (() => { try { return JSON.parse(r.detalle).actor || 'Sistema (automático)'; } catch (e) { return 'Sistema (automático)'; } })()], ['Módulo', r => r.modulo], ['Acción', r => r.accion],
    ['Descripción', r => r.descripcion], ['Detalle', r => r.detalle], ['IP', r => r.ip]
  ], filas);
}

// ---------- Verificación de pagos ----------
function filtrosPagos(f) {
  const condiciones = [], params = [];
  rangoFechas(f, 'p.fecha_pago', condiciones, params);
  if (f.estado) {
    const estado = f.estado === 'Anulado' ? 'Cancelado' : f.estado;
    if (!['Pagado', 'Pendiente', 'Cancelado'].includes(estado)) throw new AppError('Estado inválido.');
    condiciones.push('p.estado = ?'); params.push(estado);
  }
  // Un pago en partes aparece al filtrar por cualquiera de sus métodos
  if (f.metodo) { condiciones.push('(p.metodo_pago = ? OR EXISTS (SELECT 1 FROM pagos_partes pp WHERE pp.pago_id = p.id AND pp.metodo_pago = ?))'); params.push(String(f.metodo), String(f.metodo)); }
  if (f.registrado_por) { condiciones.push('p.registrado_por = ?'); params.push(Number(f.registrado_por)); }
  if (f.texto) {
    condiciones.push('(c.nombre LIKE ? OR c.documento LIKE ? OR p.comprobante LIKE ? OR p.concepto LIKE ?)');
    const t = `%${String(f.texto).slice(0, 100)}%`;
    params.push(t, t, t, t);
  }
  return { where: condiciones.length ? 'WHERE ' + condiciones.join(' AND ') : '', params };
}

// Pago en partes: los totales por método/medio cuentan cada parte en su método (utils/pagoPartes.js)
const { PAGOS_POR_METODO, detalleMetodo } = require('../utils/pagoPartes');

const TIPO_PAGO = `CASE
    WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = p.id) THEN 'Venta'
    WHEN p.concepto LIKE 'Inscrip%' THEN 'Inscripción'
    WHEN p.concepto LIKE 'Renovaci%' THEN 'Renovación'
    ELSE 'Otro' END`;

async function listarPagos(f) {
  const { where, params } = filtrosPagos(f);
  const [filas] = await pool.query(
    `SELECT p.id, p.fecha_pago, p.comprobante, p.concepto, ${TIPO_PAGO} AS tipo, p.monto, p.metodo_pago, ${detalleMetodo()} AS metodo_detalle, p.canal,
            IF(p.estado = 'Cancelado', 'Anulado', p.estado) AS estado,
            c.id AS cliente_id, c.nombre AS cliente, c.documento,
            COALESCE(ur.nombre, IF(p.canal = 'En línea', 'Página web', NULL)) AS registrado_por, ua.nombre AS anulado_por, p.anulado_en, p.anulado_motivo
     FROM pagos p
     JOIN clientes c ON c.id = p.cliente_id
     LEFT JOIN usuarios ur ON ur.id = p.registrado_por
     LEFT JOIN usuarios ua ON ua.id = p.anulado_por
     ${where} ORDER BY p.fecha_pago DESC, p.id DESC LIMIT 1000`,
    params
  );

  const [porEstado] = await pool.query(
    `SELECT IF(p.estado = 'Cancelado', 'Anulado', p.estado) AS estado, COUNT(*) cantidad, COALESCE(SUM(p.monto), 0) total
     FROM pagos p JOIN clientes c ON c.id = p.cliente_id ${where} GROUP BY p.estado`, params);
  const [porMetodo] = await pool.query(
    `SELECT pm.metodo_pago AS metodo, COUNT(*) cantidad, COALESCE(SUM(pm.monto), 0) total
     FROM pagos p JOIN clientes c ON c.id = p.cliente_id JOIN ${PAGOS_POR_METODO} pm ON pm.id = p.id
     ${where} ${where ? 'AND' : 'WHERE'} p.estado = 'Pagado'
     GROUP BY pm.metodo_pago ORDER BY total DESC`, [...params]);
  const [porUsuario] = await pool.query(
    `SELECT COALESCE(ur.nombre, IF(p.canal = 'En línea', 'Página web', 'Sin registro (pagos antiguos)')) AS usuario, COUNT(*) cantidad, COALESCE(SUM(p.monto), 0) total
     FROM pagos p JOIN clientes c ON c.id = p.cliente_id LEFT JOIN usuarios ur ON ur.id = p.registrado_por
     ${where} ${where ? 'AND' : 'WHERE'} p.estado = 'Pagado'
     GROUP BY usuario ORDER BY total DESC`, params);

  return { filas, resumen: { porEstado, porMetodo, porUsuario } };
}

async function listarTransacciones(f = {}) {
  const cond = [], params = [];
  rangoFechas(f, 't.creado_en', cond, params);
  if (['Aprobado', 'Rechazado', 'Reembolsado', 'Pendiente'].includes(f.estado)) { cond.push('t.estado = ?'); params.push(f.estado); }
  const [filas] = await pool.query(
    `SELECT t.id, t.creado_en, t.proveedor, t.modo_prueba, t.referencia, t.concepto, t.monto, t.metodo,
            t.tarjeta_marca, t.tarjeta_ultimos4, t.estado, t.codigo_respuesta, t.mensaje, t.reembolsado_en,
            t.pago_id, p.comprobante, c.nombre AS cliente, COALESCE(u.nombre, 'Página web') AS usuario
     FROM transacciones_pasarela t
     LEFT JOIN pagos p ON p.id = t.pago_id
     LEFT JOIN clientes c ON c.id = t.cliente_id
     LEFT JOIN usuarios u ON u.id = t.creado_por
     ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''} ORDER BY t.id DESC LIMIT 500`, params);
  return filas;
}

// ---------- Monitor de caja ----------
// Ingresos (cobros por medio: Efectivo, POS, Yape/Plin, Online), egresos (salidas de efectivo y gastos del local), anulados y cierres
// de un período, más la lista de movimientos en orden, cada uno con su tipo y su medio.
async function monitorCaja(f = {}) {
  const { MEDIOS, MEDIO_SQL } = require('./cajaService');
  const { fecha } = require('../utils/validar');
  const desde = fecha(f.desde, { campo: 'La fecha "desde"', tipo: 'filtro', obligatorio: false });
  const hasta = fecha(f.hasta, { campo: 'La fecha "hasta"', tipo: 'filtro', obligatorio: false });
  const condP = [], parP = [];
  rangoFechas({ desde, hasta }, 'p.fecha_pago', condP, parP);
  const condE = [], parE = [];
  if (desde) { condE.push('e.fecha >= ?'); parE.push(desde); }
  if (hasta) { condE.push('e.fecha <= ?'); parE.push(hasta); }
  const where = (c, extra) => { const t = [...c, ...extra]; return t.length ? 'WHERE ' + t.join(' AND ') : ''; };

  const [medios] = await pool.query(
    `SELECT ${MEDIO_SQL} AS medio, COUNT(*) cantidad, COALESCE(SUM(p.monto), 0) total FROM ${PAGOS_POR_METODO} p ${where(condP, ["p.estado = 'Pagado'"])} GROUP BY medio`, parP);
  const [[anul]] = await pool.query(
    `SELECT COUNT(*) cantidad, COALESCE(SUM(p.monto), 0) total FROM pagos p ${where(condP, ["p.estado = 'Cancelado'"])}`, parP);
  const [egresosCat] = await pool.query(
    `SELECT e.categoria, COUNT(*) cantidad, COALESCE(SUM(e.monto), 0) total FROM egresos_caja e ${where(condE, ["e.estado = 'Activo'"])} GROUP BY e.categoria ORDER BY total DESC`, parE);
  const [[egrAnul]] = await pool.query(
    `SELECT COUNT(*) cantidad, COALESCE(SUM(e.monto), 0) total FROM egresos_caja e ${where(condE, ["e.estado = 'Anulado'"])}`, parE);

  // Movimientos: cobros (ingreso o anulado) y salidas de efectivo (egreso o egreso anulado), del más reciente al más antiguo
  const [pagos] = await pool.query(
    `SELECT p.id, p.fecha_pago AS fecha, IF(p.estado = 'Cancelado', 'Anulado', 'Ingreso') AS tipo, ${MEDIO_SQL} AS medio,
            COALESCE(${detalleMetodo()}, p.metodo_pago) AS metodo_pago, p.monto, p.concepto AS detalle, p.comprobante, c.nombre AS persona,
            COALESCE(ur.nombre, IF(p.canal = 'En línea', 'Página web', NULL)) AS usuario,
            ua.nombre AS anulado_por, p.anulado_motivo
       FROM pagos p JOIN clientes c ON c.id = p.cliente_id
       LEFT JOIN usuarios ur ON ur.id = p.registrado_por LEFT JOIN usuarios ua ON ua.id = p.anulado_por
      ${where(condP, ["p.estado IN ('Pagado', 'Cancelado')"])} ORDER BY p.fecha_pago DESC LIMIT 500`, parP);
  const [egresos] = await pool.query(
    `SELECT e.id, e.creado_en AS fecha, IF(e.estado = 'Anulado', 'Egreso anulado', 'Egreso') AS tipo,
            CASE e.medio WHEN 'Efectivo de caja' THEN 'Efectivo' WHEN 'Tarjeta' THEN 'POS' ELSE 'Yape/Plin' END AS medio,
            e.medio AS metodo_pago, e.monto, CONCAT(e.categoria, ': ', e.motivo) AS detalle, NULL AS comprobante, NULL AS persona,
            u.nombre AS usuario, ua.nombre AS anulado_por, e.anulado_motivo
       FROM egresos_caja e LEFT JOIN usuarios u ON u.id = e.registrado_por LEFT JOIN usuarios ua ON ua.id = e.anulado_por
      ${where(condE, [])} ORDER BY e.creado_en DESC LIMIT 500`, parE);
  const movimientos = [...pagos.map(m => ({ ...m, origen: 'pago' })), ...egresos.map(m => ({ ...m, origen: 'egreso' }))]
    .sort((a, b) => new Date(b.fecha) - new Date(a.fecha)).slice(0, 500)
    .map(m => ({ ...m, monto: Number(m.monto) }));

  const condC = [], parC = [];
  if (desde) { condC.push('c.fecha >= ?'); parC.push(desde); }
  if (hasta) { condC.push('c.fecha <= ?'); parC.push(hasta); }
  const [cierres] = await pool.query(
    `SELECT c.id, DATE_FORMAT(c.fecha, '%Y-%m-%d') AS fecha, c.esperado_efectivo, c.declarado_efectivo, c.diferencia, c.total_cobrado,
            c.observaciones, c.cerrado_en, u.nombre AS cerrado_por
       FROM cierres_caja c LEFT JOIN usuarios u ON u.id = c.cerrado_por ${condC.length ? 'WHERE ' + condC.join(' AND ') : ''} ORDER BY c.fecha DESC LIMIT 60`, parC);

  const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
  const porMedio = MEDIOS.map(m => { const x = medios.find(y => y.medio === m); return { medio: m, cantidad: x ? Number(x.cantidad) : 0, total: r2(x ? x.total : 0) }; });
  const ingresos = r2(porMedio.reduce((t, m) => t + m.total, 0));
  const totalEgresos = r2(egresosCat.reduce((t, e) => t + Number(e.total), 0));
  const efectivo = porMedio.find(m => m.medio === 'Efectivo').total;
  return {
    resumen: {
      ingresos, porMedio,
      egresos: { total: totalEgresos, cantidad: egresosCat.reduce((t, e) => t + Number(e.cantidad), 0), porCategoria: egresosCat.map(e => ({ categoria: e.categoria, cantidad: Number(e.cantidad), total: r2(e.total) })) },
      anulados: { pagos: { cantidad: Number(anul.cantidad), total: r2(anul.total) }, egresos: { cantidad: Number(egrAnul.cantidad), total: r2(egrAnul.total) } },
      efectivoNeto: r2(efectivo - totalEgresos),
      diferenciaCierres: r2(cierres.reduce((t, c) => t + Number(c.diferencia), 0))
    },
    movimientos,
    cierres: cierres.map(c => ({ ...c, esperado_efectivo: Number(c.esperado_efectivo), declarado_efectivo: Number(c.declarado_efectivo), diferencia: Number(c.diferencia), total_cobrado: Number(c.total_cobrado) }))
  };
}

module.exports = { listarActividad, opcionesFiltroActividad, exportarActividadCSV, listarPagos, listarTransacciones, monitorCaja };
