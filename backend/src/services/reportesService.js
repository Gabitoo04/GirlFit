// =============================================
// GIRL FIT - Reportes del negocio
// =============================================
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal, sumarDias } = require('../utils/constantes');
const { SQL_PENDIENTES } = require('./avisosService');


// Rango por defecto: últimos 30 días. Máximo 2 años por consulta.
function rango(q) {
  const hasta = q.hasta || fechaLocal();
  const desde = q.desde || sumarDias(hasta, -29);
  const { fecha } = require('../utils/validar');
  fecha(desde, { campo: 'La fecha "desde"', tipo: 'filtro' });
  fecha(hasta, { campo: 'La fecha "hasta"', tipo: 'filtro' });
  if (desde > hasta) throw new AppError('La fecha "desde" no puede ser posterior a "hasta".');
  if (sumarDias(desde, 731) < hasta) throw new AppError('El rango máximo es de 2 años.');
  return { desde, hasta };
}

// La venta en recepción (entrega 'Inmediata') es la tienda en el local; recojo o delivery es la tienda online (web/app)
const TIPO_PAGO = `CASE
    WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = p.id AND v.entrega = 'Inmediata') THEN 'Tienda en el local'
    WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = p.id) THEN 'Tienda online'
    WHEN p.concepto LIKE 'Inscrip%' THEN 'Inscripción'
    WHEN p.concepto LIKE 'Renovaci%' THEN 'Renovación'
    WHEN p.concepto LIKE 'Cambio de membres%' THEN 'Cambio de membresía'
    WHEN p.concepto LIKE '%membres%' THEN 'Membresía'
    ELSE 'Otro' END`;
// Balance del negocio: membresías (inscripción + renovación) frente a la tienda (local y online)
const GRUPO_PAGO = `CASE
    WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = p.id AND v.entrega = 'Inmediata') THEN 'Tienda en el local'
    WHEN EXISTS (SELECT 1 FROM ventas v WHERE v.pago_id = p.id) THEN 'Tienda online'
    WHEN p.concepto LIKE 'Inscrip%' OR p.concepto LIKE 'Renovaci%' OR p.concepto LIKE '%membres%' THEN 'Membresías'
    ELSE 'Otro' END`;
const GRUPOS = ['Membresías', 'Tienda en el local', 'Tienda online', 'Otro'];

// Solo pagos cobrados (los anulados y pendientes no son ingresos)
async function ingresos(q) {
  const { desde, hasta } = rango(q);
  const agrupar = q.agrupar === 'mes' ? 'mes' : 'dia';
  const periodo = agrupar === 'mes' ? "DATE_FORMAT(p.fecha_pago, '%Y-%m')" : "DATE_FORMAT(p.fecha_pago, '%Y-%m-%d')";
  const base = "FROM pagos p WHERE p.estado = 'Pagado' AND p.fecha_pago >= ? AND p.fecha_pago < (? + INTERVAL 1 DAY)";
  const params = [desde, hasta];
  const [porPeriodo] = await pool.query(`SELECT ${periodo} AS periodo, COUNT(*) cantidad, SUM(p.monto) total ${base} GROUP BY periodo ORDER BY periodo`, params);
  // Pago en partes: cada parte suma en su método
  const { PAGOS_POR_METODO } = require('../utils/pagoPartes');
  const [porMetodo] = await pool.query(`SELECT p.metodo_pago AS metodo, COUNT(*) cantidad, SUM(p.monto) total ${base.replace('FROM pagos p', `FROM ${PAGOS_POR_METODO} p`)} GROUP BY p.metodo_pago ORDER BY total DESC`, params);
  const [porTipo] = await pool.query(`SELECT ${TIPO_PAGO} AS tipo, COUNT(*) cantidad, SUM(p.monto) total ${base} GROUP BY tipo ORDER BY total DESC`, params);
  const [[resumen]] = await pool.query(`SELECT COUNT(*) cantidad, COALESCE(SUM(p.monto), 0) total ${base}`, params);
  // Balance: cuánto deja cada parte del negocio en total y en cada día/mes
  const [filasBalance] = await pool.query(`SELECT ${periodo} AS periodo, ${GRUPO_PAGO} AS grupo, COUNT(*) cantidad, SUM(p.monto) total ${base} GROUP BY periodo, grupo ORDER BY periodo`, params);
  const totalGeneral = Number(resumen.total) || 0;
  const balance = {
    grupos: GRUPOS.map(g => {
      const filas = filasBalance.filter(f => f.grupo === g);
      const total = filas.reduce((t, f) => t + Number(f.total), 0);
      return { grupo: g, cantidad: filas.reduce((t, f) => t + Number(f.cantidad), 0), total, porcentaje: totalGeneral ? Math.round(total * 1000 / totalGeneral) / 10 : 0 };
    }).filter(g => g.grupo !== 'Otro' || g.cantidad),
    porPeriodo: [...new Set(filasBalance.map(f => f.periodo))].map(per => ({
      periodo: per,
      ...Object.fromEntries(GRUPOS.map(g => [g, Number((filasBalance.find(f => f.periodo === per && f.grupo === g) || {}).total || 0)]))
    }))
  };
  // Gastos del local del mismo período (Caja -> Gastos; los anulados no cuentan)
  const [[gastos]] = await pool.query(
    "SELECT COUNT(*) cantidad, COALESCE(SUM(monto), 0) total FROM egresos_caja WHERE estado = 'Activo' AND fecha >= ? AND fecha <= ?", params);
  return { desde, hasta, agrupar, porPeriodo, porMetodo, porTipo, balance, resumen, gastos: { cantidad: Number(gastos.cantidad), total: Number(gastos.total) } };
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

// Productos vendidos en el período (pagos cobrados): unidades y monto de cada producto, separados entre la venta en el
// local (recepción, entrega 'Inmediata') y la tienda web/app (recojo o delivery). Un pago anulado no cuenta.
async function productos(q) {
  const { desde, hasta } = rango(q);
  const [filas] = await pool.query(
    `SELECT pr.id, pr.nombre, pr.categoria,
            SUM(d.cantidad) AS unidades, SUM((d.subtotal - d.descuento_combo)) AS monto,
            SUM(IF(v.entrega = 'Inmediata', d.cantidad, 0)) AS unidades_local,
            SUM(IF(v.entrega = 'Inmediata', 0, d.cantidad)) AS unidades_web,
            SUM(IF(v.entrega = 'Inmediata', (d.subtotal - d.descuento_combo), 0)) AS monto_local,
            SUM(IF(v.entrega = 'Inmediata', 0, (d.subtotal - d.descuento_combo))) AS monto_web,
            COUNT(DISTINCT v.id) AS ventas
       FROM ventas_detalle d JOIN ventas v ON v.id = d.venta_id JOIN pagos p ON p.id = v.pago_id JOIN productos pr ON pr.id = d.producto_id
      WHERE p.estado = 'Pagado' AND p.fecha_pago >= ? AND p.fecha_pago < (? + INTERVAL 1 DAY)
      GROUP BY pr.id ORDER BY unidades DESC, monto DESC, pr.nombre`, [desde, hasta]);
  const n = (x) => Math.round(Number(x || 0) * 100) / 100;
  const lista = filas.map(f => ({ id: f.id, nombre: f.nombre, categoria: f.categoria, ventas: Number(f.ventas),
    unidades: Number(f.unidades), monto: n(f.monto), unidades_local: Number(f.unidades_local), unidades_web: Number(f.unidades_web),
    monto_local: n(f.monto_local), monto_web: n(f.monto_web) }));
  const suma = (k) => lista.reduce((t, f) => t + f[k], 0);
  return { desde, hasta, filas: lista,
    resumen: { productos: lista.length, unidades: suma('unidades'), monto: n(suma('monto')), unidades_local: suma('unidades_local'),
      unidades_web: suma('unidades_web'), monto_local: n(suma('monto_local')), monto_web: n(suma('monto_web')) } };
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
       JOIN (SELECT cliente_id, MIN(fecha_inicio) AS inicio FROM clientes_membresias WHERE estado <> 'Cancelada' GROUP BY cliente_id) ins ON ins.cliente_id = c.id
      -- Quien nunca vino cuenta desde que se inscribió (una recién inscrita aún no "dejó de venir")
      WHERE c.estado = 'Activo' AND DATE(COALESCE(ult.ultima, ins.inicio)) <= CURDATE() - INTERVAL ? DAY
      GROUP BY c.id, c.nombre, c.documento, c.telefono, c.correo, ult.ultima
      ORDER BY ult.ultima IS NULL DESC, ult.ultima`, [dias]);
  return { dias, filas };
}

// ---------- Retención ----------
// Una membresía "renovó" si la clienta tiene otra (no cancelada) que empieza después de esta y a más tardar
// 15 días después de su vencimiento. Se cuentan solo las membresías ya vencidas (hasta hoy).
const GRACIA_RENOVACION = 15;
const RENOVO = `EXISTS (SELECT 1 FROM clientes_membresias n WHERE n.cliente_id = m.cliente_id AND n.id <> m.id AND n.estado <> 'Cancelada'
                  AND n.fecha_inicio > m.fecha_inicio AND n.fecha_inicio <= m.fecha_vencimiento + INTERVAL ${GRACIA_RENOVACION} DAY)`;

async function retencion(q) {
  const meses = [3, 6, 12].includes(Number(q.meses)) ? Number(q.meses) : 6;
  const hoy = fechaLocal();
  const [a, mes] = hoy.split('-').map(Number);
  const inicio = new Date(a, mes - meses, 1);
  const desde = `${inicio.getFullYear()}-${String(inicio.getMonth() + 1).padStart(2, '0')}-01`;
  const [vencimientos] = await pool.query(
    `SELECT DATE_FORMAT(m.fecha_vencimiento, '%Y-%m') AS mes, COUNT(*) AS vencieron, SUM(${RENOVO}) AS renovaron
     FROM clientes_membresias m WHERE m.estado <> 'Cancelada' AND m.fecha_vencimiento BETWEEN ? AND ? - INTERVAL 1 DAY
     GROUP BY mes ORDER BY mes`, [desde, hoy]);
  const [nuevas] = await pool.query(
    `SELECT DATE_FORMAT(primera, '%Y-%m') AS mes, COUNT(*) AS nuevas
     FROM (SELECT cliente_id, MIN(fecha_inicio) AS primera FROM clientes_membresias WHERE estado <> 'Cancelada' GROUP BY cliente_id) x
     WHERE primera BETWEEN ? AND ? GROUP BY mes`, [desde, hoy]);
  // Una fila por mes, aunque no haya datos
  const porMes = [];
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(a, mes - 1 - i, 1);
    const clave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const v = vencimientos.find(x => x.mes === clave) || { vencieron: 0, renovaron: 0 };
    const vencieron = Number(v.vencieron), renovaron = Number(v.renovaron);
    porMes.push({ mes: clave, vencieron, renovaron, no_renovaron: vencieron - renovaron,
      nuevas: Number((nuevas.find(x => x.mes === clave) || {}).nuevas || 0),
      tasa: vencieron ? Math.round((renovaron / vencieron) * 100) : null });
  }
  const total = porMes.reduce((t, m) => ({ vencieron: t.vencieron + m.vencieron, renovaron: t.renovaron + m.renovaron, nuevas: t.nuevas + m.nuevas }), { vencieron: 0, renovaron: 0, nuevas: 0 });
  const [[{ activas }]] = await pool.query(
    "SELECT COUNT(DISTINCT cliente_id) AS activas FROM clientes_membresias WHERE estado = 'Activa' AND fecha_inicio <= CURDATE() AND fecha_vencimiento >= CURDATE()");
  return { meses, desde, gracia_dias: GRACIA_RENOVACION, porMes,
    resumen: { ...total, tasa: total.vencieron ? Math.round((total.renovaron / total.vencieron) * 100) : null, activas: Number(activas) } };
}

// Clientas cuya última membresía venció en los últimos N días y no tienen otra vigente ni futura: para llamarlas
async function noRenovaron(q) {
  const dias = Math.min(Math.max(parseInt(q.dias, 10) || 60, 1), 365);
  const [filas] = await pool.query(
    `SELECT c.id AS cliente_id, c.nombre, c.documento, c.telefono, c.correo,
            (SELECT tipo FROM clientes_membresias z WHERE z.cliente_id = c.id AND z.estado <> 'Cancelada' ORDER BY z.fecha_vencimiento DESC LIMIT 1) AS tipo,
            DATE_FORMAT(u.vence, '%Y-%m-%d') AS vencio, DATEDIFF(CURDATE(), u.vence) AS dias,
            (SELECT COUNT(*) FROM asistencias s WHERE s.cliente_id = c.id AND s.estado = 'Ingreso Exitoso') AS asistencias
       FROM (SELECT cliente_id, MAX(fecha_vencimiento) AS vence FROM clientes_membresias WHERE estado <> 'Cancelada' GROUP BY cliente_id) u
       JOIN clientes c ON c.id = u.cliente_id
      WHERE c.estado = 'Activo' AND u.vence < CURDATE() AND u.vence >= CURDATE() - INTERVAL ? DAY
      ORDER BY u.vence DESC`, [dias]);
  return { dias, filas: filas.map(f => ({ ...f, dias: Number(f.dias), asistencias: Number(f.asistencias) })) };
}

// Exportación a Excel (CSV) de cada reporte: devuelve { nombre, csv } o null si el reporte no existe
const { generarCSV } = require('../utils/csv');
const EXPORTACIONES = {
  ingresos: async (q) => {
    const d = await ingresos(q);
    const parte = (r, g) => ((d.balance.porPeriodo.find(b => b.periodo === r.periodo) || {})[g] || 0).toFixed(2);
    return { nombre: 'reporte_ingresos', csv: generarCSV([[d.agrupar === 'mes' ? 'Mes' : 'Día', r => r.periodo], ['Pagos', r => r.cantidad], ['Total S/', r => Number(r.total).toFixed(2)],
      ['Membresías S/', r => parte(r, 'Membresías')], ['Tienda en el local S/', r => parte(r, 'Tienda en el local')], ['Tienda online S/', r => parte(r, 'Tienda online')]], d.porPeriodo) };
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
  'no-renovaron': async (q) => {
    const d = await noRenovaron(q);
    return { nombre: 'reporte_no_renovaron', csv: generarCSV([['Clienta', r => r.nombre], ['DNI', r => r.documento], ['Teléfono', r => r.telefono], ['Correo', r => r.correo],
      ['Última membresía', r => r.tipo], ['Venció', r => r.vencio], ['Días desde que venció', r => r.dias], ['Asistencias totales', r => r.asistencias]], d.filas) };
  },
  retencion: async (q) => {
    const d = await retencion(q);
    return { nombre: 'reporte_retencion', csv: generarCSV([['Mes', r => r.mes], ['Vencieron', r => r.vencieron], ['Renovaron', r => r.renovaron],
      ['No renovaron', r => r.no_renovaron], ['Tasa de renovación %', r => r.tasa ?? '-'], ['Clientas nuevas', r => r.nuevas]], d.porMes) };
  },
  productos: async (q) => {
    const d = await productos(q);
    return { nombre: `reporte_productos_${d.desde}_${d.hasta}`, csv: generarCSV([['Producto', r => r.nombre], ['Categoría', r => r.categoria || ''],
      ['Unidades', r => r.unidades], ['En el local', r => r.unidades_local], ['Tienda web', r => r.unidades_web],
      ['Total S/', r => r.monto.toFixed(2)], ['Local S/', r => r.monto_local.toFixed(2)], ['Web S/', r => r.monto_web.toFixed(2)]], d.filas) };
  },
  inactivas: async (q) => {
    const d = await inactivas(q);
    return { nombre: 'reporte_clientas_inactivas', csv: generarCSV([['Clienta', r => r.nombre], ['DNI', r => r.documento], ['Teléfono', r => r.telefono], ['Correo', r => r.correo],
      ['Membresía vence', r => r.vence], ['Última asistencia', r => r.ultima_asistencia || 'Nunca'], ['Días sin venir', r => r.dias_sin_venir ?? '-']], d.filas) };
  }
};
const exportar = (reporte, q) => (EXPORTACIONES[reporte] ? EXPORTACIONES[reporte](q) : null);

module.exports = { ingresos, productos, asistencias, porVencer, inactivas, retencion, noRenovaron, exportar };
