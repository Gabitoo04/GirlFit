// =============================================
// GIRL FIT - Planilla del personal
// =============================================
// Pedido del usuario: los pagos al personal entran en los egresos del local (Caja → Gastos, categoría Sueldos) y salen
// SIEMPRE en efectivo de la caja: se restan del efectivo esperado del día, como cualquier gasto (cajaService).
// Cada persona tiene su forma de pago (la configura quien maneja el Personal):
//   - Mensual: su sueldo del mes · Quincenal: la mitad del sueldo en cada quincena
//   - Por hora: horas de turno del mes (Mi turno / huella / rostro, asistencias_personal) × su tarifa
//   - Por clase: clases dictadas (se escriben al pagar) × su tarifa
// Además, adelantos (se descuentan solos de lo que falta pagar en el mes) y bonos (se suman aparte).
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal } = require('../utils/constantes');

const FORMAS = ['Mensual', 'Quincenal', 'Por hora', 'Por clase'];
const TIPOS = ['Sueldo', 'Quincena', 'Horas', 'Clases', 'Adelanto', 'Bono'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];
const redondear = (n) => Math.round(Number(n || 0) * 100) / 100;
const nombreMes = (p) => `${MESES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}`;

function mesValido(mes) {
  const hoy = fechaLocal().slice(0, 7);
  const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes || '')) ? mes : hoy;
  if (m > hoy) throw new AppError('Ese mes todavía no llega.');
  return m;
}

// Lo que corresponde pagar en el mes según la forma de pago (sin bonos). null si falta configurar
function corresponde(u, horas) {
  if (!u.forma_pago) return null;
  if (u.forma_pago === 'Mensual' || u.forma_pago === 'Quincenal') return u.sueldo === null ? null : redondear(u.sueldo);
  if (u.forma_pago === 'Por hora') return u.tarifa === null ? null : redondear(horas * Number(u.tarifa));
  return null; // por clase: depende de las clases que se escriban al pagar
}

// El personal con su forma de pago, horas del mes, lo pagado y lo que falta (lo pagado incluye adelantos)
async function resumen(mes) {
  mes = mesValido(mes);
  const desde = `${mes}-01`;
  const [personal] = await pool.query(
    `SELECT u.id, u.nombre, u.perfil, u.genero, u.forma_pago, u.sueldo, u.tarifa,
            COALESCE((SELECT SUM(TIMESTAMPDIFF(MINUTE, a.entrada, a.salida)) FROM asistencias_personal a
               WHERE a.usuario_id = u.id AND a.tipo = 'Turno' AND a.salida IS NOT NULL AND a.eliminado_en IS NULL
                 AND a.entrada >= ? AND a.entrada < (? + INTERVAL 1 MONTH)), 0) AS minutos
       FROM usuarios u WHERE u.estado = 'Activo' AND u.perfil <> 'Cliente' ORDER BY u.nombre`, [desde, desde]);
  const [pagos] = await pool.query(
    `SELECT e.usuario_id, e.tipo_planilla, SUM(e.monto) AS total, SUM(COALESCE(e.cantidad, 0)) AS cantidad
       FROM egresos_caja e WHERE e.estado = 'Activo' AND e.categoria = 'Sueldos' AND e.periodo = ? AND e.usuario_id IS NOT NULL
      GROUP BY e.usuario_id, e.tipo_planilla`, [mes]);
  const filas = personal.map(u => {
    const de = (tipo) => pagos.filter(p => p.usuario_id === u.id && (!tipo || p.tipo_planilla === tipo));
    const suma = (lista) => redondear(lista.reduce((t, p) => t + Number(p.total), 0));
    const horas = Math.round(Number(u.minutos) / 6) / 10; // con un decimal
    const sueldoPagado = suma(de().filter(p => !['Bono', 'Adelanto'].includes(p.tipo_planilla)));
    const adelantos = suma(de('Adelanto'));
    const bonos = suma(de('Bono'));
    const debe = corresponde({ ...u, sueldo: u.sueldo === null ? null : Number(u.sueldo), tarifa: u.tarifa === null ? null : Number(u.tarifa) }, horas);
    return {
      id: u.id, nombre: u.nombre, perfil: u.perfil, genero: u.genero, forma_pago: u.forma_pago,
      sueldo: u.sueldo === null ? null : Number(u.sueldo), tarifa: u.tarifa === null ? null : Number(u.tarifa),
      horas, corresponde: debe, pagado: sueldoPagado, adelantos, bonos,
      clases: Number((de('Clases')[0] || {}).cantidad || 0),
      falta: debe === null ? null : Math.max(0, redondear(debe - sueldoPagado - adelantos))
    };
  });
  const total = redondear(pagos.reduce((t, p) => t + Number(p.total), 0));
  const [movimientos] = await pool.query(
    `SELECT e.id, DATE_FORMAT(e.fecha, '%Y-%m-%d') AS fecha, e.monto, e.tipo_planilla AS tipo, e.cantidad, e.motivo, e.estado, e.anulado_motivo,
            u.nombre AS persona, r.nombre AS registrado_por,
            (e.fecha = CURDATE() AND e.estado = 'Activo' AND NOT EXISTS (SELECT 1 FROM cierres_caja c WHERE c.fecha = e.fecha)) AS anulable
       FROM egresos_caja e LEFT JOIN usuarios u ON u.id = e.usuario_id LEFT JOIN usuarios r ON r.id = e.registrado_por
      WHERE e.categoria = 'Sueldos' AND e.periodo = ? ORDER BY e.id DESC`, [mes]);
  return { mes, nombre_mes: nombreMes(mes), total, personal: filas, movimientos: movimientos.map(m => ({ ...m, monto: Number(m.monto), cantidad: m.cantidad === null ? null : Number(m.cantidad), anulable: !!m.anulable })) };
}

// Forma de pago de una persona (Personal → Planilla)
async function configurar(usuarioId, d = {}) {
  const validar = require('../utils/validar');
  const [[u]] = await pool.query("SELECT id, nombre FROM usuarios WHERE id = ? AND estado <> 'Eliminado'", [Number(usuarioId) || 0]);
  if (!u) throw new AppError('No encontramos a esa persona.', 404);
  if (!FORMAS.includes(d.forma_pago)) throw new AppError('Elige cómo se le paga: mensual, quincenal, por hora o por clase.');
  const fijo = d.forma_pago === 'Mensual' || d.forma_pago === 'Quincenal';
  const sueldo = fijo ? validar.monto(d.sueldo, { campo: 'El sueldo del mes', min: 0, max: 100000 }) : null;
  const tarifa = fijo ? null : validar.monto(d.tarifa, { campo: d.forma_pago === 'Por hora' ? 'El pago por hora' : 'El pago por clase', min: 0, max: 10000 });
  if (fijo && !(sueldo > 0)) throw new AppError('El sueldo debe ser mayor a 0.');
  if (!fijo && !(tarifa > 0)) throw new AppError('La tarifa debe ser mayor a 0.');
  await pool.query('UPDATE usuarios SET forma_pago = ?, sueldo = ?, tarifa = ? WHERE id = ?', [d.forma_pago, sueldo, tarifa, u.id]);
  return { id: u.id, nombre: u.nombre, forma_pago: d.forma_pago, sueldo, tarifa };
}

// Paga (o adelanta, o da un bono): un egreso en efectivo de la caja, con a quién, el tipo y el mes
async function pagar(usuarioId, d = {}, registradoPor) {
  const validar = require('../utils/validar');
  const [[u]] = await pool.query("SELECT id, nombre, forma_pago FROM usuarios WHERE id = ? AND estado = 'Activo'", [Number(usuarioId) || 0]);
  if (!u) throw new AppError('No encontramos a esa persona (o no está activa).', 404);
  if (!TIPOS.includes(d.tipo)) throw new AppError('Elige qué se paga: sueldo, quincena, horas, clases, adelanto o bono.');
  const periodo = mesValido(d.periodo);
  let cantidad = null;
  if (d.tipo === 'Horas' || d.tipo === 'Clases') {
    cantidad = validar.monto(d.cantidad, { campo: d.tipo === 'Horas' ? 'Las horas' : 'Las clases', min: 0, max: 1000 });
    if (!(cantidad > 0)) throw new AppError(`Escribe cuántas ${d.tipo === 'Horas' ? 'horas' : 'clases'} se pagan.`);
  }
  const nota = validar.textoLibre(d.nota, { campo: 'La nota', max: 80, real: true });
  const detalle = { Sueldo: 'Sueldo', Quincena: 'Quincena', Horas: `${cantidad} h`, Clases: `${cantidad} clase(s)`, Adelanto: 'Adelanto', Bono: 'Bono' }[d.tipo];
  const motivo = `Planilla · ${u.nombre} · ${detalle} de ${nombreMes(periodo)}${nota ? ` · ${nota}` : ''}`.slice(0, 200);
  // Misma salida de efectivo que un gasto (valida el monto, que haya efectivo y que la caja de hoy esté abierta)
  const caja = require('./cajaService');
  const e = await caja.registrarEgreso({ monto: d.monto, categoria: 'Sueldos', motivo, medio: 'Efectivo de caja' }, registradoPor);
  await pool.query('UPDATE egresos_caja SET usuario_id = ?, tipo_planilla = ?, periodo = ?, cantidad = ? WHERE id = ?', [u.id, d.tipo, periodo, cantidad, e.id]);
  require('../sockets/web').avisarWeb(['caja', 'personal']);
  return { ...e, persona: u.nombre, tipo: d.tipo, periodo };
}

module.exports = { FORMAS, TIPOS, resumen, configurar, pagar };
