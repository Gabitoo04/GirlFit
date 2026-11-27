// =============================================
// GIRL FIT - No duplicar lo que se borró (borrado lógico)
// =============================================
// Al crear algo con el mismo nombre que uno ELIMINADO (rutina, membresía, producto, combo, sede, entrenadora,
// espacio...), se reutiliza ese registro con los datos nuevos en vez de crear otro: así no quedan dos filas iguales
// (una activa y otra eliminada) y conserva su historial. Si ya hay uno vivo (activo o desactivado) con ese nombre, se
// avisa para no tener dos iguales. El nombre se compara sin mayúsculas ni espacios de los extremos.
const { pool } = require('../config/db');
const { AppError } = require('./errores');

const igual = (nombre) => String(nombre || '').trim().toLowerCase();

// Id del eliminado con ese nombre (el más reciente), o null
async function eliminadoConNombre(tabla, nombre, { columna = 'nombre', eliminado = 'Eliminado' } = {}) {
  const [[f]] = await pool.query('SELECT id FROM ?? WHERE LOWER(TRIM(??)) = ? AND estado = ? ORDER BY id DESC LIMIT 1',
    [tabla, columna, igual(nombre), eliminado]);
  return f ? f.id : null;
}

// Error si ya hay uno vivo con ese nombre (excepto: el que se está editando)
async function exigirNombreLibre(tabla, nombre, { columna = 'nombre', eliminado = 'Eliminado', excepto = null, que = 'un registro llamado' } = {}) {
  const [[f]] = await pool.query('SELECT ?? AS nombre FROM ?? WHERE LOWER(TRIM(??)) = ? AND estado <> ? AND id <> ? LIMIT 1',
    [columna, tabla, columna, igual(nombre), eliminado, Number(excepto) || 0]);
  if (f) throw new AppError(`Ya existe ${que} "${f.nombre}". Edítalo en vez de crear otro, o usa otro nombre.`, 409);
}

module.exports = { eliminadoConNombre, exigirNombreLibre };
