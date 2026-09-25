// authMiddleware.js - Arquitectura Limpia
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

module.exports = { requireRole };
