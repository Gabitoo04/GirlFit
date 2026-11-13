// =============================================
// GIRL FIT - Progreso de la clienta (Mi cuenta)
// =============================================
// La clienta marca "Hice mi entrenamiento de hoy" con su duración. Con eso ve sus entrenamientos del mes,
// los minutos, las semanas seguidas entrenando (racha) y las últimas 8 semanas. Las calorías se estiman en su
// dispositivo con su peso (que no se guarda aquí): este servicio solo maneja fechas y minutos.
const { pool } = require('../config/db');
const { AppError } = require('../utils/errores');
const { entero } = require('../utils/validar');
const { fechaLocal, sumarDias } = require('../utils/constantes');

const SEMANAS = 8;
// Lunes de la semana de una fecha (AAAA-MM-DD)
const lunes = (f) => { const [a, m, d] = f.split('-').map(Number); const dia = (new Date(a, m - 1, d).getDay() + 6) % 7; return sumarDias(f, -dia); };

async function marcar(clienteId, { minutos }) {
  const min = entero(minutos, { campo: 'La duración', min: 10, max: 240 });
  const [[r]] = await pool.query("SELECT rutina_id FROM cliente_rutinas WHERE cliente_id = ? AND estado = 'Activa' ORDER BY desde DESC LIMIT 1", [clienteId]);
  await pool.query(
    'INSERT INTO entrenamientos (cliente_id, fecha, minutos, rutina_id) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE minutos = VALUES(minutos)',
    [clienteId, fechaLocal(), min, r ? r.rutina_id : null]);
  return resumen(clienteId);
}

// Solo el de hoy (por si lo marcó por error)
async function deshacer(clienteId) {
  // Borrado lógico: queda con 0 minutos (no cuenta en el progreso) y se puede volver a marcar
  await pool.query('UPDATE entrenamientos SET minutos = 0 WHERE cliente_id = ? AND fecha = ?', [clienteId, fechaLocal()]);
  return resumen(clienteId);
}

async function resumen(clienteId) {
  const hoy = fechaLocal();
  const desde = sumarDias(lunes(hoy), -7 * (SEMANAS - 1));
  const [filas] = await pool.query(
    "SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, minutos FROM entrenamientos WHERE cliente_id = ? AND fecha >= ? AND minutos > 0 ORDER BY fecha", [clienteId, desde]);
  const [[totales]] = await pool.query(
    'SELECT COUNT(*) AS sesiones, COALESCE(SUM(minutos), 0) AS minutos FROM entrenamientos WHERE cliente_id = ? AND fecha >= ? AND minutos > 0', [clienteId, hoy.slice(0, 8) + '01']);
  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM entrenamientos WHERE cliente_id = ? AND minutos > 0', [clienteId]);
  const semanas = [];
  for (let i = SEMANAS - 1; i >= 0; i--) {
    const inicio = sumarDias(lunes(hoy), -7 * i), fin = sumarDias(inicio, 6);
    const dentro = filas.filter(f => f.fecha >= inicio && f.fecha <= fin);
    semanas.push({ inicio, sesiones: dentro.length, minutos: dentro.reduce((t, f) => t + f.minutos, 0) });
  }
  // Racha: semanas seguidas con al menos un entrenamiento (si esta semana aún no entrena, cuenta desde la anterior)
  let racha = 0;
  for (let i = semanas.length - 1 - (semanas[semanas.length - 1].sesiones ? 0 : 1); i >= 0 && semanas[i].sesiones; i--) racha++;
  const deHoy = filas.find(f => f.fecha === hoy);
  return {
    hoy: deHoy ? { minutos: deHoy.minutos } : null,
    este_mes: { sesiones: Number(totales.sesiones), minutos: Number(totales.minutos) },
    semanas, racha_semanas: racha, total: Number(total)
  };
}

module.exports = { marcar, deshacer, resumen };
