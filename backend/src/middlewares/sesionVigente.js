// =============================================
// GIRL FIT - La sesión del personal sigue valiendo solo si su cuenta sigue igual
// =============================================
// En cada petición con sesión se relee al trabajador en la BD. La sesión se cierra si:
//   - la cuenta ya no está Activa (desactivada o eliminada), o
//   - su contraseña cambió (recuperación, Mi perfil o el Admin): la sesión guarda un "sello" de la clave.
// El perfil se toma siempre de la BD: si el Admin le cambia el perfil, aplica al instante.
const crypto = require('crypto');
const { pool } = require('../config/db');

// Huella corta de la clave guardada (nunca la clave ni el hash completo)
const sello = (passwordHash) => crypto.createHash('sha256').update(String(passwordHash)).digest('hex').slice(0, 16);

const CAMPOS = ['userId', 'userNombre', 'userCorreo', 'userPerfil', 'sello'];
function cerrar(session) {
  for (const c of CAMPOS) delete session[c];
}

// true si la sesión del personal sigue vigente (y actualiza su perfil); si no, la deja sin usuario
async function vigente(session) {
  if (!session || !session.userId) return false;
  const [[u]] = await pool.execute('SELECT estado, perfil, nombre, password_hash FROM usuarios WHERE id = ?', [session.userId]);
  if (!u || u.estado !== 'Activo' || session.sello !== sello(u.password_hash)) {
    cerrar(session);
    return false;
  }
  session.userPerfil = u.perfil;
  session.userNombre = u.nombre;
  return true;
}

// Archivos que no usan la sesión: no hace falta consultar la BD por cada imagen o script
const SIN_SESION = /^\/(img|css|js|panel-app|paginaweb|socket\.io)\//;

function middleware(req, res, next) {
  if (!req.session || !req.session.userId || SIN_SESION.test(req.path)) return next();
  vigente(req.session).then(() => next(), next);
}

module.exports = { sello, vigente, middleware };
