// =============================================
// GIRL FIT - Auditoría: actividad de usuarios y verificación de pagos
// =============================================
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { generarCSV } = require('../utils/csv');

const { FECHA } = require('../utils/constantes');
const POR_PAGINA = 10;
const MAX_EXPORTAR = 10000;

function rangoFechas(f, columna, condiciones, params) {
  if (f.desde) {
    if (!FECHA.test(f.desde)) throw new AppError('Fecha "desde" inválida.');
    condiciones.push(`${columna} >= ?`); params.push(f.desde);
  }
  if (f.hasta) {
    if (!FECHA.test(f.hasta)) throw new AppError('Fecha "hasta" inválida.');
    condiciones.push(`${columna} < (? + INTERVAL 1 DAY)`); params.push(f.hasta);
  }
}

// ---------- Actividad de usuarios (bitácora) ----------
function filtrosActividad(f) {
  const condiciones = [], params = [];
  if (f.usuario_id) { condiciones.push('b.usuario_id = ?'); params.push(Number(f.usuario_id)); }
  if (f.modulo) { condiciones.push('b.modulo = ?'); params.push(String(f.modulo)); }
  if (f.accion) { condiciones.push('b.accion = ?'); params.push(String(f.accion)); }
  if (f.texto) { condiciones.push('b.descripcion LIKE ?'); params.push(`%${String(f.texto).slice(0, 100)}%`); }
  rangoFechas(f, 'b.fecha', condiciones, params);
  return { where: condiciones.length ? 'WHERE ' + condiciones.join(' AND ') : '', params };
}

function filaActividad(r) {
  let detalle = null;
  if (r.detalle) { try { detalle = JSON.parse(r.detalle); } catch (e) { detalle = r.detalle; } }
  return { ...r, detalle };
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
    ['Fecha', r => r.fecha], ['Usuario', r => r.usuario], ['Módulo', r => r.modulo], ['Acción', r => r.accion],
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
  if (f.metodo) { condiciones.push('p.metodo_pago = ?'); params.push(String(f.metodo)); }
  if (f.registrado_por) { condiciones.push('p.registrado_por = ?'); params.push(Number(f.registrado_por)); }
  if (f.texto) {
    condiciones.push('(c.nombre LIKE ? OR c.documento LIKE ? OR p.comprobante LIKE ? OR p.concepto LIKE ?)');
    const t = `%${String(f.texto).slice(0, 100)}%`;
    params.push(t, t, t, t);
  }
  return { where: condiciones.length ? 'WHERE ' + condiciones.join(' AND ') : '', params };
}

const TIPO_PAGO = `CASE
    WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = p.id) THEN 'Venta'
    WHEN p.concepto LIKE 'Inscrip%' THEN 'Inscripción'
    WHEN p.concepto LIKE 'Renovaci%' THEN 'Renovación'
    ELSE 'Otro' END`;

async function listarPagos(f) {
  const { where, params } = filtrosPagos(f);
  const [filas] = await pool.query(
    `SELECT p.id, p.fecha_pago, p.comprobante, p.concepto, ${TIPO_PAGO} AS tipo, p.monto, p.metodo_pago, p.canal,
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
    `SELECT p.metodo_pago AS metodo, COUNT(*) cantidad, COALESCE(SUM(p.monto), 0) total
     FROM pagos p JOIN clientes c ON c.id = p.cliente_id ${where} ${where ? 'AND' : 'WHERE'} p.estado = 'Pagado'
     GROUP BY p.metodo_pago ORDER BY total DESC`, params);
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

module.exports = { listarActividad, opcionesFiltroActividad, exportarActividadCSV, listarPagos, listarTransacciones };
