// =============================================
// GIRL FIT - Cierre de caja diario
// =============================================
// El sistema calcula lo esperado: efectivo cobrado en recepción, más el efectivo que los repartidores rindieron ese
// día, menos las salidas de efectivo (egresos pagados con efectivo de la caja) del día.
// El efectivo que cobra un repartidor del gimnasio al entregar (pagos.repartidor_id) lo entrega en recepción ese
// mismo día (rendicionService) y entra a la caja como lo contado en la rendición. La caja no se cierra mientras
// algún repartidor tenga efectivo sin rendir.
// Gastos del local (luz, agua, alquiler...): de cualquier fecha y pagados con cualquier medio; solo los de
// "Efectivo de caja" restan del cierre.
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
const CATEGORIAS_EGRESO = ['Luz', 'Agua', 'Alquiler', 'Internet y teléfono', 'Sueldos', 'Mantenimiento', 'Pago a repartidor',
  'Compra', 'Pago a proveedor', 'Retiro del dueño', 'Devolución a clienta', 'Otro'];
const MEDIOS_EGRESO = ['Efectivo de caja', 'Yape/Plin', 'Transferencia', 'Tarjeta'];
const EFECTIVO_CAJA = 'Efectivo de caja';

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
      WHERE e.fecha = ? AND e.medio = ? ORDER BY e.id`, [fecha, EFECTIVO_CAJA]);
  // Efectivo cobrado por repartidores ese día (lo tienen ellos hasta rendirlo) y lo que rindieron ese día
  const [[{ efectivoRepartidores }]] = await pool.query(
    `SELECT COALESCE(SUM(p.monto), 0) efectivoRepartidores FROM ${PAGOS_POR_METODO} p
      WHERE ${rangoDia} AND p.estado = 'Pagado' AND p.metodo_pago = 'Efectivo' AND p.repartidor_id IS NOT NULL`, [fecha, fecha]);
  const [rendiciones] = await pool.query(
    `SELECT r.id, r.efectivo_recibido, r.yape_recibido, r.pedidos, DATE_FORMAT(r.creado_en, '%H:%i') hora, CONCAT(rp.nombres, ' ', rp.apellidos) repartidor
       FROM rendiciones_repartidor r JOIN repartidores rp ON rp.id = r.repartidor_id WHERE r.fecha = ? ORDER BY r.id`, [fecha]);
  // Efectivo cobrado por repartidores hasta ese día que todavía no rinden (bloquea el cierre)
  const [porRendir] = await pool.query(
    `SELECT r.id, CONCAT(r.nombres, ' ', r.apellidos) AS repartidor, SUM(p.monto) AS efectivo FROM ${PAGOS_POR_METODO} p
       JOIN repartidores r ON r.id = p.repartidor_id
      WHERE p.estado = 'Pagado' AND p.metodo_pago = 'Efectivo' AND p.rendicion_id IS NULL AND p.fecha_pago < (? + INTERVAL 1 DAY)
      GROUP BY r.id ORDER BY r.nombres`, [fecha]);

  const totalCobrado = redondear(porMetodo.reduce((s, m) => s + Number(m.total), 0));
  const porMedio = MEDIOS.map(m => { const f = medios.find(x => x.medio === m); return { medio: m, cantidad: f ? Number(f.cantidad) : 0, total: redondear(f ? f.total : 0) }; });
  // En la caja física está el efectivo cobrado en recepción y el que rindieron los repartidores, menos lo que se sacó
  const efectivoCobrado = redondear(porMedio.find(m => m.medio === 'Efectivo').total - Number(efectivoRepartidores));
  const totalRendido = redondear(rendiciones.reduce((t, r) => t + Number(r.efectivo_recibido), 0));
  // Lo que rindieron por Yape/Plin a la cuenta del gimnasio: no está en la caja física (solo se informa)
  const rendidoPorYape = redondear(rendiciones.reduce((t, r) => t + Number(r.yape_recibido || 0), 0));
  const totalEgresos = redondear(egresos.filter(e => e.estado === 'Activo').reduce((t, e) => t + Number(e.monto), 0));
  return {
    fecha,
    esperadoEfectivo: redondear(efectivoCobrado + totalRendido - totalEgresos),
    efectivoCobrado,
    totalRendido,
    rendidoPorYape,
    rendiciones: rendiciones.map(r => ({ ...r, efectivo_recibido: redondear(r.efectivo_recibido), yape_recibido: redondear(r.yape_recibido) })),
    efectivoRepartidores: redondear(efectivoRepartidores),
    porRendir: porRendir.map(r => ({ id: r.id, repartidor: r.repartidor, efectivo: redondear(r.efectivo) })),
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
  if (actual.porRendir.length) {
    throw new AppError(`Antes de cerrar la caja recibe la rendición de ${actual.porRendir.map(r => `${r.repartidor} (S/ ${r.efectivo.toFixed(2)})`).join(', ')} en Delivery → Rendiciones.`, 409);
  }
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
       JSON.stringify({ porMetodo: actual.porMetodo, porMedio: actual.porMedio, porUsuario: actual.porUsuario, anulados: actual.anulados.length, efectivoCobrado: actual.efectivoCobrado, totalRendido: actual.totalRendido, totalEgresos: actual.totalEgresos }), observaciones || null, usuarioId]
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

// ---------- Salidas de efectivo y gastos del local (egresos) ----------
// Con efectivo de la caja: solo del día de hoy y mientras la caja de hoy siga abierta (después del cierre ya no
// cuadraría). Con Yape/Plin, transferencia o tarjeta: de cualquier fecha hasta hoy (no tocan el cierre).
async function cajaAbiertaHoy(que = 'registrar ni anular salidas de efectivo') {
  const hoy = fechaLocal();
  const [[cierre]] = await pool.query('SELECT id FROM cierres_caja WHERE fecha = ?', [hoy]);
  if (cierre) throw new AppError(`La caja de hoy ya está cerrada: ya no se pueden ${que}.`, 409);
  return hoy;
}

async function registrarEgreso({ monto, categoria, motivo, medio, fecha }, usuarioId) {
  const validar = require('../utils/validar');
  medio = medio || EFECTIVO_CAJA;
  if (!MEDIOS_EGRESO.includes(medio)) throw new AppError('Elige cómo se pagó.');
  const valor = validar.monto(monto, { campo: 'El monto', min: 0, max: 100000 });
  if (!(valor > 0)) throw new AppError('El monto debe ser mayor a 0.');
  if (!CATEGORIAS_EGRESO.includes(categoria)) throw new AppError('Elige el tipo de gasto.');
  const texto = validar.textoLibre(motivo, { campo: 'El detalle', obligatorio: true, max: 200, real: true });
  if (texto.length < 4) throw new AppError('Explica en pocas palabras para qué fue el dinero.');
  let dia;
  if (medio === EFECTIVO_CAJA) {
    dia = await cajaAbiertaHoy();
    if (fecha && fecha !== dia) throw new AppError('Con efectivo de la caja solo se anotan gastos de hoy (el efectivo de otros días ya se contó en su cierre).');
    // No se puede sacar más efectivo del que hay en la caja
    const { esperadoEfectivo } = await calcular(dia);
    if (valor > esperadoEfectivo) throw new AppError(`En la caja solo debería haber ${'S/ ' + esperadoEfectivo.toFixed(2)} en efectivo.`);
  } else {
    dia = fecha || fechaLocal();
    if (FECHA.test(dia) && dia > fechaLocal()) throw new AppError('La fecha del gasto no puede ser futura.');
    dia = validar.fecha(dia, { campo: 'La fecha del gasto', tipo: 'filtro' });
  }
  const [r] = await pool.query('INSERT INTO egresos_caja (fecha, monto, categoria, medio, motivo, registrado_por) VALUES (?, ?, ?, ?, ?, ?)',
    [dia, redondear(valor), categoria, medio, texto, usuarioId]);
  return { id: r.insertId, fecha: dia, monto: redondear(valor), categoria, medio, motivo: texto };
}

async function anularEgreso(id, motivo, usuarioId) {
  const texto = String(motivo || '').trim().slice(0, 255);
  if (texto.length < 4) throw new AppError('Indica por qué se anula.');
  const [[e]] = await pool.query("SELECT id, fecha, monto, categoria, medio, estado, DATE_FORMAT(fecha, '%Y-%m-%d') AS dia FROM egresos_caja WHERE id = ?", [id]);
  if (!e) throw new AppError('Gasto no encontrado.', 404);
  if (e.estado !== 'Activo') throw new AppError('Ese gasto ya estaba anulado.');
  if (e.medio === EFECTIVO_CAJA) {
    const hoy = await cajaAbiertaHoy();
    if (e.dia !== hoy) throw new AppError('Las salidas de efectivo de la caja solo se pueden anular el mismo día.');
  }
  await pool.query("UPDATE egresos_caja SET estado = 'Anulado', anulado_por = ?, anulado_en = NOW(), anulado_motivo = ? WHERE id = ?", [usuarioId, texto, id]);
  return { id: Number(id), monto: Number(e.monto), categoria: e.categoria };
}

// Gastos del local de un mes ('AAAA-MM'): lista, total por tipo y por medio (los anulados se listan pero no suman)
async function gastos({ mes, categoria } = {}) {
  const hoy = fechaLocal();
  mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes || '')) ? mes : hoy.slice(0, 7);
  if (mes > hoy.slice(0, 7)) throw new AppError('Ese mes todavía no llega.');
  const desde = `${mes}-01`;
  const filtros = ['e.fecha >= ?', 'e.fecha < (? + INTERVAL 1 MONTH)'];
  const params = [desde, desde];
  if (categoria) {
    if (!CATEGORIAS_EGRESO.includes(categoria)) throw new AppError('Tipo de gasto inválido.');
    filtros.push('e.categoria = ?'); params.push(categoria);
  }
  const [filas] = await pool.query(
    `SELECT e.id, DATE_FORMAT(e.fecha, '%Y-%m-%d') fecha, e.monto, e.categoria, e.medio, e.motivo, e.estado, e.anulado_motivo,
            u.nombre AS registrado_por, ua.nombre AS anulado_por, f.egreso_id IS NOT NULL AS tiene_foto,
            (e.medio <> ? OR (e.fecha = ? AND NOT EXISTS (SELECT 1 FROM cierres_caja c WHERE c.fecha = e.fecha))) AS anulable
       FROM egresos_caja e LEFT JOIN usuarios u ON u.id = e.registrado_por LEFT JOIN usuarios ua ON ua.id = e.anulado_por
       LEFT JOIN egresos_fotos f ON f.egreso_id = e.id
      WHERE ${filtros.join(' AND ')} ORDER BY e.fecha DESC, e.id DESC`, [EFECTIVO_CAJA, hoy, ...params]);
  const activos = filas.filter(f => f.estado === 'Activo');
  const sumarPor = (campo) => Object.entries(activos.reduce((m, f) => { m[f[campo]] = (m[f[campo]] || 0) + Number(f.monto); return m; }, {}))
    .map(([nombre, total]) => ({ nombre, total: redondear(total) })).sort((a, b) => b.total - a.total);
  return {
    mes,
    total: redondear(activos.reduce((t, f) => t + Number(f.monto), 0)),
    porCategoria: sumarPor('categoria'),
    porMedio: sumarPor('medio'),
    gastos: filas.map(f => ({ ...f, monto: redondear(f.monto), tiene_foto: !!f.tiene_foto, anulable: f.estado === 'Activo' && !!f.anulable }))
  };
}

// Foto del recibo (opcional): se achica y se guarda sin metadatos
async function guardarFotoEgreso(id, buffer) {
  const [[e]] = await pool.query("SELECT id FROM egresos_caja WHERE id = ? AND estado = 'Activo'", [Number(id) || 0]);
  if (!e) throw new AppError('Gasto no encontrado.', 404);
  const foto = await require('../utils/imagen').fotoJpeg(buffer);
  await pool.query('INSERT INTO egresos_fotos (egreso_id, foto) VALUES (?, ?) ON DUPLICATE KEY UPDATE foto = VALUES(foto), creado_en = NOW()', [e.id, foto]);
  return { id: e.id };
}
async function fotoEgreso(id) {
  const [[f]] = await pool.query('SELECT foto FROM egresos_fotos WHERE egreso_id = ?', [Number(id) || 0]);
  return f ? f.foto : null;
}

// Salidas y cierre comparten candado: dos salidas a la vez no gastan el mismo efectivo y ninguna queda después del cierre
const { conCandado } = require('../utils/candado');
const enCaja = (fn) => (...a) => conCandado('caja', () => fn(...a));
module.exports = { MEDIOS, MEDIO_SQL, CATEGORIAS_EGRESO, MEDIOS_EGRESO, calcular, obtener, cerrar: enCaja(cerrar), historial,
  registrarEgreso: enCaja(registrarEgreso), anularEgreso: enCaja(anularEgreso), gastos, guardarFotoEgreso, fotoEgreso, cajaAbiertaHoy };
