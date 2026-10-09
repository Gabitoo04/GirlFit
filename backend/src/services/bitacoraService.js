const { pool } = require('../config/db');

// Bitácora = registro de auditoría: quién hizo qué, en qué módulo, sobre qué registro y qué cambió.
// Nunca debe romper la operación principal: si falla, solo se informa en consola.
class BitacoraService {
  // extra = { modulo, entidad, entidad_id, detalle (objeto: antes/después, etc.), ip }
  async registrar(usuario_id, accion, descripcion, extra = {}) {
    if (!usuario_id) return; // Si no hay usuario en sesión, ignorar
    try {
      await pool.execute(
        'INSERT INTO bitacora (usuario_id, accion, modulo, entidad, entidad_id, descripcion, detalle, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          usuario_id,
          accion,
          extra.modulo || null,
          extra.entidad || null,
          extra.entidad_id || null,
          descripcion,
          extra.detalle ? JSON.stringify(extra.detalle) : null,
          extra.ip || null
        ]
      );
    } catch (error) {
      console.error('Error registrando en bitácora:', error);
    }
  }

  // Atajo para controladores: toma el usuario y la IP de la petición
  async desdeReq(req, accion, descripcion, extra = {}) {
    return this.registrar(req.session && req.session.userId, accion, descripcion, { ...extra, ip: req.ip });
  }
}

// Solo los campos que cambiaron, para guardar "antes → después" sin ruido
function diferencias(antes, despues, campos) {
  const cambios = {};
  for (const c of campos) {
    const a = antes ? antes[c] : undefined, d = despues ? despues[c] : undefined;
    if (d !== undefined && String(a ?? '') !== String(d ?? '')) cambios[c] = { antes: a ?? null, despues: d ?? null };
  }
  return cambios;
}

module.exports = new BitacoraService();
module.exports.diferencias = diferencias;
