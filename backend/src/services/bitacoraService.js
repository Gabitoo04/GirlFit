const { pool } = require('../config/db');
const { AsyncLocalStorage } = require('async_hooks');

// Bitácora = registro de auditoría: quién hizo qué, en qué módulo, sobre qué registro y qué cambió.
// Nunca debe romper la operación principal: si falla, solo se informa en consola.
// Desde el 17/11/2026 registra TODO (pedido de la dueña):
//   - lo del personal (usuario_id),
//   - lo de clientas, visitantes y repartidores desde la web, la app o el portal (actor en el detalle, sin usuario),
//   - lo que el sistema hace solo (actor "Sistema (automático)").
// "peticion" marca si durante una petición ya se anotó algo: si no, el registro general (middlewares/bitacoraGeneral.js)
// la anota al terminar, para que ningún cambio quede sin registrar.
const peticion = new AsyncLocalStorage();
const SISTEMA = 'Sistema (automático)';
class BitacoraService {
  // extra = { modulo, entidad, entidad_id, detalle (objeto: antes/después, etc.), ip }
  async registrar(usuario_id, accion, descripcion, extra = {}) {
    const marca = peticion.getStore();
    if (marca) marca.anotado = true;
    // Sin usuario del personal: se anota igual, con quién lo hizo (clienta, visitante, repartidor o el sistema)
    if (!usuario_id) extra = { ...extra, detalle: { ...(extra.detalle && typeof extra.detalle === 'object' ? extra.detalle : {}), actor: extra.actor || SISTEMA } };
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

  // Atajo para controladores: toma el usuario y la IP de la petición (sin personal en sesión: quién fue, según la sesión)
  async desdeReq(req, accion, descripcion, extra = {}) {
    const userId = req.session && req.session.userId;
    return this.registrar(userId, accion, descripcion, { ...extra, ip: req.ip, ...(userId ? {} : { actor: await actorDe(req) }) });
  }

  // Lo que el sistema hace solo (tareas programadas, avisos, revisión de pagos en línea...)
  async sistema(accion, descripcion, extra = {}) {
    return this.registrar(null, accion, descripcion, { ...extra, actor: SISTEMA });
  }
}

// Quién hizo algo sin ser del personal: clienta de Mi cuenta/app, repartidor o visitante de la web
async function actorDe(req) {
  const s = req.session || {};
  try {
    if (s.repartidorId) {
      const [[r]] = await pool.query("SELECT CONCAT(nombres, ' ', apellidos) AS nombre FROM repartidores WHERE id = ?", [s.repartidorId]);
      return `Repartidor ${r ? r.nombre : '#' + s.repartidorId}`;
    }
    if (s.cuentas && s.cuentas.length) {
      const [[c]] = await pool.query('SELECT nombre FROM clientes WHERE id = ?', [s.cuentas[0]]);
      return `Clienta ${c ? c.nombre : '#' + s.cuentas[0]} (Mi cuenta)`;
    }
  } catch (e) { /* sin datos: queda como visitante */ }
  if (/^\/api\/publico\/webhooks/.test(req.originalUrl || '')) return 'Pasarela de pagos (Mercado Pago)';
  return 'Visitante de la web';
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
module.exports.actorDe = actorDe;
module.exports.SISTEMA = SISTEMA;
