// =============================================
// GIRL FIT - Aforo en vivo (página web)
// =============================================
// "Ahora en el gimnasio: 12 personas · Tranquilo". Cuenta a quienes ingresaron en los últimos N minutos y aún no
// tienen salida marcada en recepción: con la salida deja de contar al instante; si no se marca, deja de contar
// sola tras la duración promedio de una visita (90 min por defecto). Solo se publica el número.
// Ajustes en Gestión de Tienda (config_web.json): aforo_activo, aforo_maximo, aforo_minutos.
const { pool } = require('../config/db');
const configWeb = require('./configWebService');
const { AppError } = require('../utils/errores');
const { entero } = require('../utils/validar');

function ajustes() {
  const c = configWeb.leer();
  return {
    activo: c.aforo_activo !== false,
    maximo: Number(c.aforo_maximo) > 0 ? Number(c.aforo_maximo) : 40,
    minutos: Number(c.aforo_minutos) > 0 ? Number(c.aforo_minutos) : 90
  };
}

async function estado() {
  const a = ajustes();
  if (!a.activo) return { activo: false };
  const [[{ personas }]] = await pool.query(
    `SELECT COUNT(DISTINCT cliente_id) AS personas FROM asistencias
     WHERE estado = 'Ingreso Exitoso' AND salida_en IS NULL AND fecha_hora >= NOW() - INTERVAL ? MINUTE`, [a.minutos]);
  const n = Number(personas);
  const porcentaje = Math.min(100, Math.round((n / a.maximo) * 100));
  const nivel = porcentaje >= 75 ? 'Lleno' : porcentaje >= 40 ? 'Moderado' : 'Tranquilo';
  return { activo: true, personas: n, maximo: a.maximo, porcentaje, nivel, minutos: a.minutos };
}

function guardar({ activo, maximo, minutos }) {
  if (typeof activo !== 'boolean') throw new AppError('Indica si se muestra el aforo.');
  const max = entero(maximo, { campo: 'El aforo máximo', min: 1, max: 2000 });
  const min = entero(minutos, { campo: 'La duración de la visita', min: 15, max: 300 });
  configWeb.guardarAjustes({ aforo_activo: activo, aforo_maximo: max, aforo_minutos: min });
  return ajustes();
}

module.exports = { estado, ajustes, guardar };
