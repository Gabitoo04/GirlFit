const { pool } = require('../config/db');
const { AsyncLocalStorage } = require('async_hooks');

// Bitácora = registro de auditoría: quién hizo qué, en qué módulo, sobre qué registro y qué cambió.
// Nunca debe romper la operación principal: si falla, solo se informa en consola.
// Registra todo lo del sistema de gestión (pedido de la dueña, 17/11/2026):
//   - lo que hace el personal en el panel (usuario_id),
//   - lo que el sistema hace solo (actor "Sistema (automático)").
// Lo de la página web, la app de las clientas y el portal del repartidor NO va a la bitácora.
// "peticion" marca si durante una petición ya se anotó algo: si no, el registro general (middlewares/bitacoraGeneral.js)
// la anota al terminar, para que ningún cambio quede sin registrar.
const peticion = new AsyncLocalStorage();
const SISTEMA = 'Sistema (automático)';
class BitacoraService {
  // extra = { modulo, entidad, entidad_id, detalle (objeto: antes/después, etc.), ip }
  async registrar(usuario_id, accion, descripcion, extra = {}) {
    const marca = peticion.getStore();
    if (marca) marca.anotado = true;
    // Sin usuario del personal solo se anota lo que hace el sistema solo (sistema()); lo de la web, la app o el portal no
    if (!usuario_id && extra.actor !== SISTEMA) return;
    if (!usuario_id) extra = { ...extra, detalle: { ...(extra.detalle && typeof extra.detalle === 'object' ? extra.detalle : {}), actor: SISTEMA } };
    try {
      await pool.execute(
        'INSERT INTO bitacora (usuario_id, accion, modulo, entidad, entidad_id, descripcion, detalle, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          usuario_id || null,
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

  // Atajo para controladores: toma el usuario y la IP de la petición (sin personal en sesión no se anota)
  async desdeReq(req, accion, descripcion, extra = {}) {
    return this.registrar(req.session && req.session.userId, accion, descripcion, { ...extra, ip: req.ip });
  }

  // Lo que el sistema hace solo (tareas programadas, avisos, revisión de pagos en línea...)
  async sistema(accion, descripcion, extra = {}) {
    return this.registrar(null, accion, descripcion, { ...extra, actor: SISTEMA });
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

// Actividad de las últimas 24 horas (Dashboard): lo que hicieron las personas; lo automático se ve en Auditoría
BitacoraService.prototype.reciente = async function () {
  const [filas] = await pool.execute(
    `SELECT b.id, b.accion, b.descripcion, b.fecha, u.nombre AS usuario
     FROM bitacora b LEFT JOIN usuarios u ON b.usuario_id = u.id
     WHERE b.fecha >= DATE_SUB(NOW(), INTERVAL 24 HOUR) AND b.accion NOT IN ('AUTOMATICO', 'AVISO') ORDER BY b.fecha DESC LIMIT 10`);
  return filas;
};

module.exports = new BitacoraService();
module.exports.diferencias = diferencias;
module.exports.peticion = peticion;
module.exports.SISTEMA = SISTEMA;
