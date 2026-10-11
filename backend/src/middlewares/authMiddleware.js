// authMiddleware.js - Arquitectura Limpia
const { pool } = require('../config/db');

function requireRole(...roles) {
  return (req, res, next) => {
    // 1. Verificar si hay sesión activa
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ error: 'No autorizado. Inicia sesión.' });
    }

    // 2. Verificar permisos de rol (si se especificaron)
    if (roles.length > 0 && !roles.includes(req.session.userPerfil)) {
      return res.status(403).json({ error: 'No tienes permiso para realizar esta acción.' });
    }

    // 3. Continuar al controlador
    next();
  };
}

// =============================================
// Permisos dinámicos: perfiles → perfil_opciones → opciones
// El Admin los edita desde el módulo Perfiles; el backend respeta lo mismo que el sidebar.
// =============================================
const CACHE_TTL_MS = 30 * 1000;
const cacheRutas = new Map(); // nombrePerfil -> { rutas: Set, expira }

async function obtenerRutasPerfil(nombrePerfil) {
  const enCache = cacheRutas.get(nombrePerfil);
  if (enCache && enCache.expira > Date.now()) return enCache.rutas;

  const [rows] = await pool.execute(
    `SELECT o.ruta
     FROM perfiles p
     JOIN perfil_opciones po ON po.perfil_id = p.id
     JOIN opciones o ON o.id = po.opcion_id
     WHERE p.nombre = ? AND p.estado = 'Activo' AND o.estado = 'Activo'`,
    [nombrePerfil]
  );
  const rutas = new Set(rows.map(r => r.ruta));
  cacheRutas.set(nombrePerfil, { rutas, expira: Date.now() + CACHE_TTL_MS });
  return rutas;
}

// Llamar al crear/editar/eliminar perfiles para que el cambio aplique al instante
function invalidarCachePermisos() {
  cacheRutas.clear();
}

// Permite el acceso si el perfil tiene AL MENOS UNA de las opciones (módulos) indicadas.
// El Admin siempre tiene acceso total.
function requireOpcion(...rutas) {
  return async (req, res, next) => {
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ error: 'No autorizado. Inicia sesión.' });
    }
    if (req.session.userPerfil === 'Admin') return next();

    try {
      const permitidas = await obtenerRutasPerfil(req.session.userPerfil);
      if (rutas.some(r => permitidas.has(r))) return next();
      return res.status(403).json({ error: 'Tu perfil no tiene acceso a este módulo.' });
    } catch (e) {
      console.error('[authMiddleware] Error verificando permisos:', e);
      return res.status(500).json({ error: 'Error verificando permisos' });
    }
  };
}

// Pantallas del sistema (HTML): el servidor solo las entrega con sesión y si el perfil tiene ese módulo
// (cada pantalla es una opción en la BD, igual que el menú y las APIs). Devuelve null si puede verla, o la
// dirección a la que hay que mandarlo: el login, o su primer módulo permitido.
async function destinoPantalla(req, pantalla) {
  if (!req.session || !req.session.userId) return '/login';
  if (req.session.userPerfil === 'Admin') return null;
  const permitidas = await obtenerRutasPerfil(req.session.userPerfil);
  if (permitidas.has(pantalla)) return null;
  const primera = [...permitidas][0];
  return primera ? '/' + primera : '/login';
}

module.exports = { requireRole, requireOpcion, obtenerRutasPerfil, invalidarCachePermisos, destinoPantalla };
