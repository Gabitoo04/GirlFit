// =============================================
// GIRL FIT - Reportes del negocio
// =============================================
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal, sumarDias } = require('../utils/constantes');
const { SQL_PENDIENTES } = require('./avisosService');

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// Rango por defecto: últimos 30 días. Máximo 2 años por consulta.
function rango(q) {
  const hasta = q.hasta || fechaLocal();
  const desde = q.desde || sumarDias(hasta, -29);
  if (!FECHA.test(desde) || !FECHA.test(hasta)) throw new AppError('Fechas inválidas.');
  if (desde > hasta) throw new AppError('La fecha "desde" no puede ser posterior a "hasta".');
  if (sumarDias(desde, 731) < hasta) throw new AppError('El rango máximo es de 2 años.');
  return { desde, hasta };
}

const TIPO_PAGO = `CASE
    WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = p.id) THEN 'Venta'
    WHEN p.concepto LIKE 'Inscrip%' THEN 'Inscripción'
    WHEN p.concepto LIKE 'Renovaci%' THEN 'Renovación'
    ELSE 'Otro' END`;

// Solo pagos cobrados (los anulados y pendientes no son ingresos)
async function ingresos(q) {
  const { desde, hasta } = rango(q);
  const agrupar = q.agrupar === 'mes' ? 'mes' : 'dia';
  const periodo = agrupar === 'mes' ? "DATE_FORMAT(p.fecha_pago, '%Y-%m')" : "DATE_FORMAT(p.fecha_pago, '%Y-%m-%d')";
  const base = "FROM pagos p WHERE p.estado = 'Pagado' AND p.fecha_pago >= ? AND p.fecha_pago < (? + INTERVAL 1 DAY)";
  const params = [desde, hasta];
  const [porPeriodo] = await pool.query(`SELECT ${periodo} AS periodo, COUNT(*) cantidad, SUM(p.monto) total ${base} GROUP BY periodo ORDER BY periodo`, params);
  const [porMetodo] = await pool.query(`SELECT p.metodo_pago AS metodo, COUNT(*) cantidad, SUM(p.monto) total ${base} GROUP BY p.metodo_pago ORDER BY total DESC`, params);
  const [porTipo] = await pool.query(`SELECT ${TIPO_PAGO} AS tipo, COUNT(*) cantidad, SUM(p.monto) total ${base} GROUP BY tipo ORDER BY total DESC`, params);
  const [[resumen]] = await pool.query(`SELECT COUNT(*) cantidad, COALESCE(SUM(p.monto), 0) total ${base}`, params);
  return { desde, hasta, agrupar, porPeriodo, porMetodo, porTipo, resumen };
}

async function asistencias(q) {
  const { desde, hasta } = rango(q);
  const base = 'FROM asistencias a WHERE a.fecha_hora >= ? AND a.fecha_hora < (? + INTERVAL 1 DAY)';
  const params = [desde, hasta];
  const [porDia] = await pool.query(
    `SELECT DATE_FORMAT(a.fecha_hora, '%Y-%m-%d') dia, SUM(a.estado = 'Ingreso Exitoso') ingresos, SUM(a.estado <> 'Ingreso Exitoso') denegados
     ${base} GROUP BY dia ORDER BY dia`, params);
  const [porHora] = await pool.query(
    `SELECT HOUR(a.fecha_hora) hora, COUNT(*) ingresos ${base} AND a.estado = 'Ingreso Exitoso' GROUP BY hora ORDER BY hora`, params);
  const [porDiaSemana] = await pool.query(
    `SELECT DAYOFWEEK(a.fecha_hora) dia_semana, COUNT(*) ingresos ${base} AND a.estado = 'Ingreso Exitoso' GROUP BY dia_semana ORDER BY dia_semana`, params);
  const [[resumen]] = await pool.query(
    `SELECT SUM(a.estado = 'Ingreso Exitoso') ingresos, SUM(a.estado <> 'Ingreso Exitoso') denegados, COUNT(DISTINCT a.cliente_id) clientas ${base}`, params);
  return { desde, hasta, porDia, porHora, porDiaSemana, resumen };
}

// Membresías que vencen en los próximos N días y aún no se renovaron
async function porVencer(q) {
  const dias = Math.min(Math.max(parseInt(q.dias, 10) || 7, 0), 90);
  const [filas] = await pool.query(
    `SELECT x.*, c.documento, c.telefono,
            (SELECT DATE_FORMAT(MAX(a.enviado_en), '%Y-%m-%d %H:%i') FROM avisos_vencimiento a WHERE a.membresia_id = x.membresia_id AND a.resultado = 'Enviado') AS ultimo_aviso
       FROM (${SQL_PENDIENTES}) x JOIN clientes c ON c.id = x.cliente_id
      ORDER BY x.vence, x.nombre`, [dias]);
  return { dias, filas };
}

// Clientas con membresía vigente que no vienen hace N días (o nunca vinieron)
async function inactivas(q) {
  const dias = Math.min(Math.max(parseInt(q.dias, 10) || 14, 1), 365);
  const [filas] = await pool.query(
    `SELECT c.id AS cliente_id, c.nombre, c.documento, c.telefono, c.correo,
            DATE_FORMAT(MAX(cm.fecha_vencimiento), '%Y-%m-%d') AS vence,
            DATE_FORMAT(ult.ultima, '%Y-%m-%d') AS ultima_asistencia,
            IF(ult.ultima IS NULL, NULL, DATEDIFF(CURDATE(), ult.ultima)) AS dias_sin_venir
       FROM clientes c
       JOIN clientes_membresias cm ON cm.cliente_id = c.id AND cm.estado = 'Activa' AND cm.fecha_inicio <= CURDATE() AND cm.fecha_vencimiento >= CURDATE()
       LEFT JOIN (SELECT cliente_id, MAX(fecha_hora) ultima FROM asistencias WHERE estado = 'Ingreso Exitoso' GROUP BY cliente_id) ult ON ult.cliente_id = c.id
      WHERE c.estado = 'Activo' AND (ult.ultima IS NULL OR ult.ultima < CURDATE() - INTERVAL ? DAY)
      GROUP BY c.id, c.nombre, c.documento, c.telefono, c.correo, ult.ultima
      ORDER BY ult.ultima IS NULL DESC, ult.ultima`, [dias]);
  return { dias, filas };
}

// Exportación a Excel (CSV) de cada reporte: devuelve { nombre, csv } o null si el reporte no existe
const { generarCSV } = require('../utils/csv');
const EXPORTACIONES = {
  ingresos: async (q) => {
    const d = await ingresos(q);
    return { nombre: 'reporte_ingresos', csv: generarCSV([[d.agrupar === 'mes' ? 'Mes' : 'Día', r => r.periodo], ['Pagos', r => r.cantidad], ['Total S/', r => Number(r.total).toFixed(2)]], d.porPeriodo) };
  },
  asistencias: async (q) => {
    const d = await asistencias(q);
    return { nombre: 'reporte_asistencias', csv: generarCSV([['Día', r => r.dia], ['Ingresos', r => r.ingresos], ['Denegados', r => r.denegados]], d.porDia) };
  },
  'por-vencer': async (q) => {
    const d = await porVencer(q);
    return { nombre: 'reporte_por_vencer', csv: generarCSV([['Clienta', r => r.nombre], ['DNI', r => r.documento], ['Teléfono', r => r.telefono], ['Correo', r => r.correo],
      ['Membresía', r => r.tipo], ['Vence', r => r.vence], ['Días restantes', r => r.dias_restantes], ['Último aviso', r => r.ultimo_aviso]], d.filas) };
  },
  inactivas: async (q) => {
    const d = await inactivas(q);
    return { nombre: 'reporte_clientas_inactivas', csv: generarCSV([['Clienta', r => r.nombre], ['DNI', r => r.documento], ['Teléfono', r => r.telefono], ['Correo', r => r.correo],
      ['Membresía vence', r => r.vence], ['Última asistencia', r => r.ultima_asistencia || 'Nunca'], ['Días sin venir', r => r.dias_sin_venir ?? '-']], d.filas) };
  }
};
const exportar = (reporte, q) => (EXPORTACIONES[reporte] ? EXPORTACIONES[reporte](q) : null);

module.exports = { ingresos, asistencias, porVencer, inactivas, exportar };
