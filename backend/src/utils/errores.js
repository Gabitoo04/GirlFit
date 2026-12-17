// =============================================
// GIRL FIT - Errores con código HTTP y manejador central
// =============================================

// Error "esperado" (validación, no encontrado, conflicto): su mensaje SÍ se muestra al usuario.
class AppError extends Error {
  constructor(mensaje, status = 400, extra = {}) {
    super(mensaje);
    this.name = 'AppError';
    this.status = status;
    this.extra = extra;
  }
}

// Copia solo los campos permitidos (evita que el navegador cambie montos, ids, estados, etc.)
function soloCampos(datos, permitidos) {
  const limpio = {};
  for (const campo of permitidos) {
    if (datos && Object.prototype.hasOwnProperty.call(datos, campo) && datos[campo] !== undefined) {
      limpio[campo] = datos[campo];
    }
  }
  return limpio;
}

// Rutas /api inexistentes: JSON en vez de la página HTML por defecto
function api404(req, res) {
  res.status(404).json({ error: 'Ruta no encontrada' });
}

// Manejador central: los errores inesperados se registran completos en el servidor,
// pero al navegador solo llega un mensaje genérico (nunca detalles de la BD).
function manejadorErrores(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El archivo o los datos enviados son demasiado grandes.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Datos con formato inválido.' });
  if (err instanceof AppError || (Number.isInteger(err.status) && err.status < 500 && err.expose !== false)) {
    // Gimnasio mixto: "La clienta…" -> "El cliente…" (utils/marca.js)
    return res.status(err.status).json({ error: require('./marca').adaptar(err.message), ...(err.extra || {}) });
  }

  // Archivo estático que no existe (/vendor, /img...): es un 404, no una falla del servidor. Los escáneres (ZAP) piden
  // miles de rutas inventadas: antes respondían 500 y llenaban el registro de errores.
  if (err.code === 'ENOENT' || err.code === 'ENOTDIR' || err.code === 'EISDIR' || err.statusCode === 404) {
    return res.status(404).json({ error: 'No encontrado.' });
  }

  const codigo = err.parent?.code || err.code;
  if (err.name === 'SequelizeUniqueConstraintError' || codigo === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: 'Ya existe un registro con esos datos.' });
  }
  if (codigo === 'ER_NO_REFERENCED_ROW_2') {
    return res.status(400).json({ error: 'El registro relacionado (cliente, producto, membresía...) no existe.' });
  }
  if (codigo === 'ER_ROW_IS_REFERENCED_2') {
    return res.status(409).json({ error: 'No se puede eliminar porque tiene pagos, ventas o asistencias. Puedes desactivarlo.' });
  }
  if (err.name === 'SequelizeValidationError' || codigo === 'WARN_DATA_TRUNCATED' || (err.name === 'SequelizeDatabaseError' && /Data truncated|Incorrect/.test(err.message))) {
    return res.status(400).json({ error: 'Datos inválidos.' });
  }

  // Inesperado: detalle completo en la consola y en logs/ (nunca al navegador)
  require('./registroErrores').registrarError(`${req.method} ${req.originalUrl}`, err);
  res.status(500).json({ error: 'Error interno del servidor' });
}

module.exports = { AppError, soloCampos, api404, manejadorErrores };
