// =============================================
// GIRL FIT - PIN de autorización para anular notas de venta
// =============================================
// Pedido de la dueña (17/11/2026): para anular una nota de venta hay que escribir un PIN de 6 dígitos que solo ve el
// perfil Administrador. Lo piden TODOS los perfiles, también el Administrador. Cambia solo cada día a medianoche
// (hora del gimnasio).
//   - No se guarda en ninguna parte: se calcula con la clave secreta del servidor (SESSION_SECRET) y la fecha de hoy.
//     El de ayer deja de servir solo.
//   - Contra adivinarlo: tras 5 intentos fallidos, esa persona queda 15 minutos sin poder anular y se avisa en la
//     campana a los administradores. Cada intento fallido queda en la bitácora.
const crypto = require('crypto');
const { AppError } = require('../utils/errores');
const { fechaLocal } = require('../utils/constantes');

const MAX_FALLOS = 5;
const ESPERA_MS = 15 * 60 * 1000;
const fallos = new Map(); // usuarioId -> { n, hasta }

function pinDe(fecha) {
  const clave = String(process.env.SESSION_SECRET || '') + '|pin-anulacion';
  const h = crypto.createHmac('sha256', clave).update(fecha).digest();
  return String(h.readUInt32BE(0) % 1000000).padStart(6, '0');
}

// Para el Administrador: el PIN de hoy y hasta cuándo sirve
function actual() {
  return { pin: pinDe(fechaLocal()), valido_hasta: 'hoy a las 23:59' };
}

// Revisa el PIN antes de anular. Lanza un error si falta, es incorrecto o la persona está bloqueada.
async function verificar(pin, usuarioId, req) {
  const f = fallos.get(usuarioId);
  if (f && f.hasta && f.hasta > Date.now()) {
    const min = Math.ceil((f.hasta - Date.now()) / 60000);
    throw new AppError(`Escribiste mal el PIN varias veces. Espera ${min} minuto(s) o pide ayuda a la administración.`, 429);
  }
  const escrito = String(pin || '').replace(/\D/g, '');
  if (!escrito) throw new AppError('Escribe el PIN de autorización de hoy (lo tiene la administración).', 403, { pide_pin: true });
  const correcto = pinDe(fechaLocal());
  const ok = escrito.length === correcto.length && crypto.timingSafeEqual(Buffer.from(escrito), Buffer.from(correcto));
  if (ok) { fallos.delete(usuarioId); return true; }

  const n = (f && !f.hasta ? f.n : 0) + 1;
  const bloqueada = n >= MAX_FALLOS;
  fallos.set(usuarioId, bloqueada ? { n, hasta: Date.now() + ESPERA_MS } : { n });
  const bitacora = require('./bitacoraService');
  if (req) await bitacora.desdeReq(req, 'PIN_FALLIDO', `Escribió mal el PIN para anular una nota de venta (intento ${n} de ${MAX_FALLOS})${bloqueada ? ': quedó 15 minutos sin poder anular' : ''}`, { modulo: 'pagos' }).catch(() => {});
  if (bloqueada) {
    const quien = (req && req.session && req.session.userNombre) || 'Alguien del personal';
    await require('./notificacionesService').crear({
      tipo: 'seguridad', titulo: `${quien} escribió mal el PIN de anulación ${MAX_FALLOS} veces`,
      detalle: 'Quedó 15 minutos sin poder anular notas de venta. Revisa Auditoría.', opcion: 'auditoria', enlace: '/auditoria',
      clave: `pin:${usuarioId}:${Date.now()}`
    });
  }
  throw new AppError(bloqueada ? 'PIN incorrecto. Por seguridad, espera 15 minutos para volver a intentar.' : `PIN incorrecto (te quedan ${MAX_FALLOS - n} intento(s)).`, 403, { pide_pin: true });
}

module.exports = { actual, verificar, pinDe, _fallos: fallos };
