// =============================================
// GIRL FIT - Cierre de caja diario
// =============================================
// El sistema calcula lo esperado (pagos cobrados del día, por método y por usuario del staff);
// quien cierra declara el efectivo contado y queda registrada la diferencia. Un cierre por día.
// Si después del cierre se anula o registra un pago de ese día, el cierre lo señala.
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal } = require('../utils/constantes');

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const redondear = (n) => Math.round(Number(n || 0) * 100) / 100;

function validarFecha(fecha) {
  fecha = fecha || fechaLocal();
  if (!FECHA.test(fecha)) throw new AppError('Fecha inválida.');
  if (fecha > fechaLocal()) throw new AppError('No se puede cerrar la caja de un día futuro.');
  return fecha;
}

async function calcular(fecha) {
  fecha = validarFecha(fecha);
  const rangoDia = "p.fecha_pago >= ? AND p.fecha_pago < (? + INTERVAL 1 DAY)";
  const [porMetodo] = await pool.query(
    `SELECT p.metodo_pago AS metodo, COUNT(*) cantidad, SUM(p.monto) total FROM pagos p
      WHERE ${rangoDia} AND p.estado = 'Pagado' GROUP BY p.metodo_pago ORDER BY p.metodo_pago`, [fecha, fecha]);
  const [porUsuario] = await pool.query(
    `SELECT COALESCE(u.nombre, 'Sin registro') AS usuario, COUNT(*) cantidad, SUM(p.monto) total,
            SUM(IF(p.metodo_pago = 'Efectivo', p.monto, 0)) efectivo
       FROM pagos p LEFT JOIN usuarios u ON u.id = p.registrado_por
      WHERE ${rangoDia} AND p.estado = 'Pagado' GROUP BY u.id, u.nombre ORDER BY total DESC`, [fecha, fecha]);
  const [anulados] = await pool.query(
    `SELECT p.id, p.comprobante, p.monto, p.metodo_pago, p.anulado_motivo, u.nombre AS anulado_por
       FROM pagos p LEFT JOIN usuarios u ON u.id = p.anulado_por
      WHERE ${rangoDia} AND p.estado = 'Cancelado' ORDER BY p.id`, [fecha, fecha]);
  const [pendientes] = await pool.query(
    `SELECT COUNT(*) cantidad, COALESCE(SUM(p.monto), 0) total FROM pagos p WHERE ${rangoDia} AND p.estado = 'Pendiente'`, [fecha, fecha]);

  const totalCobrado = redondear(porMetodo.reduce((s, m) => s + Number(m.total), 0));
  const efectivo = porMetodo.find(m => m.metodo === 'Efectivo');
  return {
    fecha,
    esperadoEfectivo: redondear(efectivo ? efectivo.total : 0),
    totalCobrado,
    cantidadPagos: porMetodo.reduce((s, m) => s + Number(m.cantidad), 0),
    porMetodo: porMetodo.map(m => ({ metodo: m.metodo, cantidad: Number(m.cantidad), total: redondear(m.total) })),
    porUsuario: porUsuario.map(u => ({ usuario: u.usuario, cantidad: Number(u.cantidad), total: redondear(u.total), efectivo: redondear(u.efectivo) })),
    anulados,
    pendientes: { cantidad: Number(pendientes[0].cantidad), total: redondear(pendientes[0].total) }
  };
}

async function obtener(fecha) {
  const actual = await calcular(fecha);
  const [[cierre]] = await pool.query(
    `SELECT c.*, u.nombre AS cerrado_por_nombre FROM cierres_caja c LEFT JOIN usuarios u ON u.id = c.cerrado_por WHERE c.fecha = ?`, [actual.fecha]);
  if (!cierre) return { cerrado: false, actual };
  const foto = cierre.totales ? JSON.parse(cierre.totales) : null;
  // ¿Cambió algo después del cierre? (pago anulado o registrado tarde)
  const cambiosPosteriores = Number(cierre.total_cobrado) !== actual.totalCobrado || Number(cierre.esperado_efectivo) !== actual.esperadoEfectivo;
  return {
    cerrado: true,
    actual,
    cierre: {
      id: cierre.id, fecha: actual.fecha, cerradoPor: cierre.cerrado_por_nombre, cerradoEn: cierre.cerrado_en,
      esperadoEfectivo: Number(cierre.esperado_efectivo), declaradoEfectivo: Number(cierre.declarado_efectivo),
      diferencia: Number(cierre.diferencia), totalCobrado: Number(cierre.total_cobrado),
      observaciones: cierre.observaciones, foto
    },
    cambiosPosteriores
  };
}

async function cerrar({ fecha, declarado_efectivo, observaciones }, usuarioId) {
  const actual = await calcular(fecha);
  if (declarado_efectivo === '' || declarado_efectivo == null) throw new AppError('Indica el efectivo contado en caja (0 o más).');
  const declarado = require('../utils/validar').monto(declarado_efectivo, { campo: 'El efectivo contado', min: 0, permiteMin: true, max: 1000000 });
  const diferencia = redondear(declarado - actual.esperadoEfectivo);
  observaciones = String(observaciones || '').trim().slice(0, 500);
  if (diferencia !== 0 && observaciones.length < 5) {
    throw new AppError('Hay una diferencia en el efectivo: explica el motivo en observaciones.');
  }
  try {
    const [r] = await pool.execute(
      `INSERT INTO cierres_caja (fecha, esperado_efectivo, declarado_efectivo, diferencia, total_cobrado, totales, observaciones, cerrado_por)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [actual.fecha, actual.esperadoEfectivo, redondear(declarado), diferencia, actual.totalCobrado,
       JSON.stringify({ porMetodo: actual.porMetodo, porUsuario: actual.porUsuario, anulados: actual.anulados.length }), observaciones || null, usuarioId]
    );
    return { id: r.insertId, fecha: actual.fecha, esperadoEfectivo: actual.esperadoEfectivo, declarado: redondear(declarado), diferencia, totalCobrado: actual.totalCobrado };
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new AppError('La caja de ese día ya fue cerrada.', 409);
    throw e;
  }
}

async function historial(q) {
  const limite = Math.min(parseInt(q.limite, 10) || 30, 365);
  const [filas] = await pool.query(
    `SELECT c.id, DATE_FORMAT(c.fecha, '%Y-%m-%d') fecha, c.esperado_efectivo, c.declarado_efectivo, c.diferencia, c.total_cobrado,
            c.observaciones, c.cerrado_en, u.nombre AS cerrado_por
       FROM cierres_caja c LEFT JOIN usuarios u ON u.id = c.cerrado_por
      ORDER BY c.fecha DESC LIMIT ?`, [limite]);
  return filas;
}

module.exports = { calcular, obtener, cerrar, historial };
