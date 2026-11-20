// =============================================
// GIRL FIT - Cierre de caja diario
// =============================================
// El sistema calcula lo esperado: efectivo cobrado en recepción menos las salidas de efectivo (egresos) del día.
// Quien cierra declara el efectivo contado y queda registrada la diferencia. Un cierre por día.
// Si después del cierre se anula o registra un pago de ese día, el cierre lo señala.
// Cada cobro tiene un medio: Efectivo, POS (tarjeta en recepción), Yape/Plin (Yape, Plin o transferencia en
// recepción) u Online (pagado en la página web).
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal, FECHA } = require('../utils/constantes');
// Pago en partes: cada parte cuenta en su método (solo la parte en efectivo entra al efectivo esperado)
const { PAGOS_POR_METODO, detalleMetodo } = require('../utils/pagoPartes');

const redondear = (n) => Math.round(Number(n || 0) * 100) / 100;

// Medio de un pago (para la caja y Auditoría)
const MEDIOS = ['Efectivo', 'POS', 'Yape/Plin', 'Online'];
const MEDIO_SQL = `CASE WHEN p.canal = 'En línea' THEN 'Online' WHEN p.metodo_pago = 'Mixto' THEN 'En partes' WHEN p.metodo_pago = 'Efectivo' THEN 'Efectivo'
  WHEN p.metodo_pago = 'Tarjeta' THEN 'POS' ELSE 'Yape/Plin' END`;
const CATEGORIAS_EGRESO = ['Compra', 'Pago a proveedor', 'Retiro del dueño', 'Devolución a clienta', 'Otro'];

function validarFecha(fecha) {
  fecha = fecha || fechaLocal();
  if (FECHA.test(fecha) && fecha > fechaLocal()) throw new AppError('No se puede cerrar la caja de un día futuro.');
  fecha = require('../utils/validar').fecha(fecha, { campo: 'La fecha', tipo: 'filtro' });
  return fecha;
}

async function calcular(fecha) {
  fecha = validarFecha(fecha);
  const rangoDia = "p.fecha_pago >= ? AND p.fecha_pago < (? + INTERVAL 1 DAY)";
  const [porMetodo] = await pool.query(
    `SELECT p.metodo_pago AS metodo, COUNT(*) cantidad, SUM(p.monto) total FROM ${PAGOS_POR_METODO} p
      WHERE ${rangoDia} AND p.estado = 'Pagado' GROUP BY p.metodo_pago ORDER BY p.metodo_pago`, [fecha, fecha]);
  const [[{ cantidadPagos }]] = await pool.query(
    `SELECT COUNT(*) cantidadPagos FROM pagos p WHERE ${rangoDia} AND p.estado = 'Pagado'`, [fecha, fecha]);
  const [porUsuario] = await pool.query(
    `SELECT COALESCE(u.nombre, 'Sin registro') AS usuario, COUNT(DISTINCT p.id) cantidad, SUM(p.monto) total,
            SUM(IF(p.metodo_pago = 'Efectivo', p.monto, 0)) efectivo
       FROM ${PAGOS_POR_METODO} p LEFT JOIN usuarios u ON u.id = p.registrado_por
      WHERE ${rangoDia} AND p.estado = 'Pagado' GROUP BY u.id, u.nombre ORDER BY total DESC`, [fecha, fecha]);
  const [anulados] = await pool.query(
    `SELECT p.id, p.comprobante, p.monto, p.metodo_pago, ${detalleMetodo()} AS metodo_detalle, p.anulado_motivo, u.nombre AS anulado_por
       FROM pagos p LEFT JOIN usuarios u ON u.id = p.anulado_por
      WHERE ${rangoDia} AND p.estado = 'Cancelado' ORDER BY p.id`, [fecha, fecha]);
  const [pendientes] = await pool.query(
    `SELECT COUNT(*) cantidad, COALESCE(SUM(p.monto), 0) total FROM pagos p WHERE ${rangoDia} AND p.estado = 'Pendiente'`, [fecha, fecha]);
  const [medios] = await pool.query(
    `SELECT ${MEDIO_SQL} AS medio, COUNT(*) cantidad, SUM(p.monto) total FROM ${PAGOS_POR_METODO} p
      WHERE ${rangoDia} AND p.estado = 'Pagado' GROUP BY medio`, [fecha, fecha]);
  const [egresos] = await pool.query(
    `SELECT e.id, e.monto, e.categoria, e.motivo, e.estado, e.creado_en, e.anulado_en, e.anulado_motivo,
            u.nombre AS registrado_por, ua.nombre AS anulado_por
       FROM egresos_caja e LEFT JOIN usuarios u ON u.id = e.registrado_por LEFT JOIN usuarios ua ON ua.id = e.anulado_por
      WHERE e.fecha = ? ORDER BY e.id`, [fecha]);

  const totalCobrado = redondear(porMetodo.reduce((s, m) => s + Number(m.total), 0));
  const porMedio = MEDIOS.map(m => { const f = medios.find(x => x.medio === m); return { medio: m, cantidad: f ? Number(f.cantidad) : 0, total: redondear(f ? f.total : 0) }; });
  // En la caja física solo está el efectivo cobrado en recepción, menos lo que se sacó (egresos activos)
  const efectivoCobrado = porMedio.find(m => m.medio === 'Efectivo').total;
  const totalEgresos = redondear(egresos.filter(e => e.estado === 'Activo').reduce((t, e) => t + Number(e.monto), 0));
  return {
    fecha,
    esperadoEfectivo: redondear(efectivoCobrado - totalEgresos),
    efectivoCobrado,
    totalEgresos,
    egresos: egresos.map(e => ({ ...e, monto: redondear(e.monto) })),
    porMedio,
    totalCobrado,
    cantidadPagos: Number(cantidadPagos), // un pago en partes cuenta una vez (en porMetodo, una vez por método)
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
       JSON.stringify({ porMetodo: actual.porMetodo, porMedio: actual.porMedio, porUsuario: actual.porUsuario, anulados: actual.anulados.length, efectivoCobrado: actual.efectivoCobrado, totalEgresos: actual.totalEgresos }), observaciones || null, usuarioId]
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

// ---------- Salidas de efectivo (egresos) ----------
// Solo del día de hoy y mientras la caja de hoy siga abierta (después del cierre ya no cuadraría)
async function cajaAbiertaHoy() {
  const hoy = fechaLocal();
  const [[cierre]] = await pool.query('SELECT id FROM cierres_caja WHERE fecha = ?', [hoy]);
  if (cierre) throw new AppError('La caja de hoy ya está cerrada: ya no se pueden registrar ni anular salidas de efectivo.', 409);
  return hoy;
}

async function registrarEgreso({ monto, categoria, motivo }, usuarioId) {
  const validar = require('../utils/validar');
  const hoy = await cajaAbiertaHoy();
  const valor = validar.monto(monto, { campo: 'El monto', min: 0, max: 100000 });
  if (!(valor > 0)) throw new AppError('El monto debe ser mayor a 0.');
  if (!CATEGORIAS_EGRESO.includes(categoria)) throw new AppError('Elige el tipo de salida.');
  const texto = validar.textoLibre(motivo, { campo: 'El motivo', obligatorio: true, max: 200, real: true });
  if (texto.length < 4) throw new AppError('Explica en pocas palabras para qué se sacó el dinero.');
  // No se puede sacar más efectivo del que hay en la caja
  const { esperadoEfectivo } = await calcular(hoy);
  if (valor > esperadoEfectivo) throw new AppError(`En la caja solo debería haber ${'S/ ' + esperadoEfectivo.toFixed(2)} en efectivo.`);
  const [r] = await pool.query('INSERT INTO egresos_caja (fecha, monto, categoria, motivo, registrado_por) VALUES (?, ?, ?, ?, ?)',
    [hoy, redondear(valor), categoria, texto, usuarioId]);
  return { id: r.insertId, fecha: hoy, monto: redondear(valor), categoria, motivo: texto };
}

async function anularEgreso(id, motivo, usuarioId) {
  const hoy = await cajaAbiertaHoy();
  const texto = String(motivo || '').trim().slice(0, 255);
  if (texto.length < 4) throw new AppError('Indica por qué se anula la salida.');
  const [[e]] = await pool.query("SELECT id, fecha, monto, categoria, estado, DATE_FORMAT(fecha, '%Y-%m-%d') AS dia FROM egresos_caja WHERE id = ?", [id]);
  if (!e) throw new AppError('Salida no encontrada.', 404);
  if (e.estado !== 'Activo') throw new AppError('Esa salida ya estaba anulada.');
  if (e.dia !== hoy) throw new AppError('Solo se pueden anular salidas de hoy.');
  await pool.query("UPDATE egresos_caja SET estado = 'Anulado', anulado_por = ?, anulado_en = NOW(), anulado_motivo = ? WHERE id = ?", [usuarioId, texto, id]);
  return { id: Number(id), monto: Number(e.monto), categoria: e.categoria };
}

// Salidas y cierre comparten candado: dos salidas a la vez no gastan el mismo efectivo y ninguna queda después del cierre
const { conCandado } = require('../utils/candado');
const enCaja = (fn) => (...a) => conCandado('caja', () => fn(...a));
module.exports = { MEDIOS, MEDIO_SQL, CATEGORIAS_EGRESO, calcular, obtener, cerrar: enCaja(cerrar), historial,
  registrarEgreso: enCaja(registrarEgreso), anularEgreso: enCaja(anularEgreso) };
