// =============================================
// Candado con nombre (GET_LOCK de MySQL)
// =============================================
// Para "revisar y luego guardar" sin que dos peticiones al mismo tiempo pasen las dos la revisión (dos salidas de
// caja con el mismo efectivo, dos asistencias de la misma clienta, varios pedidos por pagar al recibir a la vez).
// Sirve aunque haya más de un proceso del servidor: el candado lo guarda MySQL, no la memoria.
const { pool } = require('../config/db');
const { AppError } = require('./errores');

async function conCandado(nombre, fn, { segundos = 10 } = {}) {
  const clave = ('girlfit:' + nombre).slice(0, 64); // MySQL acepta hasta 64 caracteres
  const conn = await pool.getConnection();
  try {
    const [[r]] = await conn.query('SELECT GET_LOCK(?, ?) AS ok', [clave, segundos]);
    if (!r || r.ok !== 1) throw new AppError('Hay otra operación igual en curso. Intenta de nuevo en unos segundos.', 409);
    try { return await fn(); } finally { await conn.query('SELECT RELEASE_LOCK(?)', [clave]).catch(() => {}); }
  } finally { conn.release(); }
}

module.exports = { conCandado };
