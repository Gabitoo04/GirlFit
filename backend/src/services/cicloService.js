// =============================================
// GIRL FIT - Rutina según el ciclo menstrual
// =============================================
// La socia anota (en la app o en Mi cuenta) el día en que le llega el periodo. Con eso se calcula en qué fase está y la
// rutina le sugiere la intensidad: suave en la menstruación, fuerte en la folicular y la ovulatoria, moderada en la
// lútea. Lo que dura su ciclo se aprende solo con sus últimos registros.
// Datos de salud: solo los ve ella (el panel no los muestra) y al dejar de usarlo se borran de verdad (como la biometría).
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { fechaLocal, sumarDias } = require('../utils/constantes');

const CICLO = { min: 21, max: 45, normal: 28 };
const PERIODO = { min: 2, max: 10, normal: 5 };
const AVISO = 'Es una guía general para entrenar, no un consejo médico. Si tienes dolor fuerte, un sangrado fuera de lo normal o algo te preocupa, consulta con tu médico.';

// Qué conviene en cada fase (textos simples, sin jerga)
const FASES = {
  menstrual: {
    nombre: 'Menstruación', intensidad: 'Suave', nivel: 1,
    consejo: 'Escucha a tu cuerpo. Si tienes cólicos o poca energía, baja el ritmo; si te sientes bien, entrena normal.',
    ideas: ['Caminata, bici o elíptica suave (20 a 30 min)', 'Movilidad, estiramientos o yoga', 'Pesas más ligeras y más repeticiones']
  },
  folicular: {
    nombre: 'Fase folicular', intensidad: 'Alta', nivel: 3,
    consejo: 'Tu energía va subiendo: es el mejor momento para subir el peso y aprender ejercicios nuevos.',
    ideas: ['Sube un poco el peso en tus ejercicios principales', 'Intervalos (HIIT) o clases intensas', 'Prueba un ejercicio nuevo de tu rutina']
  },
  ovulatoria: {
    nombre: 'Ovulación', intensidad: 'Máxima', nivel: 4,
    consejo: 'Sueles tener más fuerza: buen momento para tus mejores marcas. Calienta bien y cuida la técnica en saltos y sentadillas.',
    ideas: ['Intenta tu mejor marca en un ejercicio', 'Calentamiento de 10 minutos (rodillas y cadera)', 'Entrenamiento de fuerza completo']
  },
  lutea: {
    nombre: 'Fase lútea', intensidad: 'Moderada', nivel: 2,
    consejo: 'Al acercarse tu periodo puedes sentirte más cansada o hinchada: mantén el peso, sin forzar marcas, y prioriza la técnica.',
    ideas: ['Mantén el peso de la semana pasada', 'Cardio moderado (30 min a ritmo cómodo)', 'Toma más agua y duerme bien']
  }
};

const dias = (desde, hasta) => {
  const [a1, m1, d1] = desde.split('-').map(Number);
  const [a2, m2, d2] = hasta.split('-').map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
};
const entero = (v, { min, max, normal }) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : normal;
};

// Lo que dura su ciclo: promedio de sus últimos registros (solo los razonables); si no hay, lo que ella puso
function cicloAprendido(inicios, puesto) {
  const ordenados = [...inicios].sort();
  const tramos = [];
  for (let i = 1; i < ordenados.length; i++) {
    const d = dias(ordenados[i - 1], ordenados[i]);
    if (d >= CICLO.min && d <= CICLO.max) tramos.push(d);
  }
  const ultimos = tramos.slice(-6);
  return ultimos.length ? Math.round(ultimos.reduce((s, d) => s + d, 0) / ultimos.length) : puesto;
}

// Fase de un día del ciclo (día 1 = primer día del periodo). La ovulación es unos 14 días antes del siguiente periodo.
function faseDe(dia, ciclo, periodo) {
  const ovulacion = ciclo - 14;
  if (dia <= periodo) return 'menstrual';
  if (dia < ovulacion - 1) return 'folicular';
  if (dia <= ovulacion + 1) return 'ovulatoria';
  return 'lutea';
}

async function deClienta(clienteId, hoy = fechaLocal()) {
  const [[c]] = await pool.query('SELECT duracion_ciclo, duracion_periodo FROM ciclo_menstrual WHERE cliente_id = ?', [clienteId]);
  if (!c) return { activo: false, aviso: AVISO, limites: { ciclo: CICLO, periodo: PERIODO } };
  const [filas] = await pool.query("SELECT DATE_FORMAT(inicio, '%Y-%m-%d') AS inicio FROM ciclo_periodos WHERE cliente_id = ? ORDER BY inicio DESC LIMIT 12", [clienteId]);
  const inicios = filas.map(f => f.inicio);
  const periodo = c.duracion_periodo;
  const ciclo = cicloAprendido(inicios, c.duracion_ciclo);
  const base = { activo: true, aviso: AVISO, limites: { ciclo: CICLO, periodo: PERIODO }, duracion_ciclo: c.duracion_ciclo, duracion_periodo: periodo, ciclo_promedio: ciclo, aprendido: ciclo !== c.duracion_ciclo || inicios.length > 1, registros: inicios.slice(0, 6) };
  if (!inicios.length) return { ...base, fase: null };
  const ultimo = inicios[0];
  const dia = dias(ultimo, hoy) + 1;
  // Pasó la fecha esperada: se sigue sugiriendo la lútea y se le recuerda anotar cuando llegue
  const retraso = Math.max(0, dia - ciclo);
  const clave = retraso ? 'lutea' : faseDe(dia, ciclo, periodo);
  const proximo = sumarDias(ultimo, ciclo);
  // La barra del ciclo: dónde empieza cada fase
  const ovulacion = ciclo - 14;
  // (con ciclos cortos y periodos largos, una fase puede quedar sin días)
  let previo = 0;
  const tramos = [['menstrual', periodo], ['folicular', ovulacion - 2], ['ovulatoria', ovulacion + 1], ['lutea', ciclo]]
    .map(([k, hasta]) => { const t = { clave: k, desde: previo + 1, hasta: Math.min(Math.max(hasta, previo), ciclo) }; previo = t.hasta; return t; })
    .filter(t => t.hasta >= t.desde).map(t => ({ ...t, nombre: FASES[t.clave].nombre }));
  return {
    ...base, ultimo_inicio: ultimo, dia: Math.min(dia, ciclo), dia_real: dia, retraso,
    fase: { clave, ...FASES[clave] }, tramos,
    proximo_periodo: retraso ? null : proximo, dias_para_proximo: retraso ? 0 : dias(hoy, proximo)
  };
}

function validarFecha(f, hoy) {
  const fecha = String(f || hoy);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || isNaN(Date.parse(fecha))) throw new AppError('Elige el día en que empezó tu periodo.');
  if (fecha > hoy) throw new AppError('El día no puede ser después de hoy.');
  if (dias(fecha, hoy) > 90) throw new AppError('Elige un día de los últimos 3 meses.');
  return fecha;
}
const avisar = () => require('../sockets/web').avisarWeb(['ciclo']);

// Activar o ajustar: lo que dura su ciclo y su periodo, y (opcional) cuándo empezó el último
async function guardar(clienteId, d = {}) {
  const hoy = fechaLocal();
  const ciclo = entero(d.duracion_ciclo, CICLO);
  const periodo = entero(d.duracion_periodo, PERIODO);
  const inicio = d.inicio ? validarFecha(d.inicio, hoy) : null;
  await pool.query(
    'INSERT INTO ciclo_menstrual (cliente_id, duracion_ciclo, duracion_periodo) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE duracion_ciclo = VALUES(duracion_ciclo), duracion_periodo = VALUES(duracion_periodo)',
    [clienteId, ciclo, periodo]);
  if (inicio) await pool.query('INSERT IGNORE INTO ciclo_periodos (cliente_id, inicio) VALUES (?, ?)', [clienteId, inicio]);
  avisar();
  return deClienta(clienteId, hoy);
}

// "Me llegó el periodo" (hoy u otro día reciente)
async function registrarInicio(clienteId, fecha) {
  const hoy = fechaLocal();
  const f = validarFecha(fecha, hoy);
  const [[c]] = await pool.query('SELECT cliente_id FROM ciclo_menstrual WHERE cliente_id = ?', [clienteId]);
  if (!c) await pool.query('INSERT INTO ciclo_menstrual (cliente_id) VALUES (?)', [clienteId]);
  // Dos registros a menos de 10 días son el mismo periodo: se queda el primero
  const [[cerca]] = await pool.query("SELECT DATE_FORMAT(inicio, '%Y-%m-%d') AS inicio FROM ciclo_periodos WHERE cliente_id = ? AND ABS(DATEDIFF(inicio, ?)) < 10 ORDER BY inicio LIMIT 1", [clienteId, f]);
  if (cerca && cerca.inicio !== f) {
    if (f < cerca.inicio) await pool.query('UPDATE ciclo_periodos SET inicio = ? WHERE cliente_id = ? AND inicio = ?', [f, clienteId, cerca.inicio]);
  } else {
    await pool.query('INSERT IGNORE INTO ciclo_periodos (cliente_id, inicio) VALUES (?, ?)', [clienteId, f]);
  }
  avisar();
  return deClienta(clienteId, hoy);
}

// Se equivocó al anotar
async function quitarInicio(clienteId, fecha) {
  await pool.query('DELETE FROM ciclo_periodos WHERE cliente_id = ? AND inicio = ?', [clienteId, String(fecha || '')]);
  avisar();
  return deClienta(clienteId);
}

// Dejar de usarlo: se borra todo de verdad (son datos de salud)
async function borrar(clienteId, conn = pool) {
  await conn.query('DELETE FROM ciclo_periodos WHERE cliente_id = ?', [clienteId]);
  await conn.query('DELETE FROM ciclo_menstrual WHERE cliente_id = ?', [clienteId]);
  if (conn === pool) avisar();
  return { activo: false, aviso: AVISO, limites: { ciclo: CICLO, periodo: PERIODO } };
}

module.exports = { deClienta, guardar, registrarInicio, quitarInicio, borrar, faseDe, cicloAprendido, FASES };
