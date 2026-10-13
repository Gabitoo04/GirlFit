// =============================================
// GIRL FIT - Envoltorios de los controladores
// =============================================
// Cualquier error (AppError, base de datos...) pasa al manejador central de app.js, que responde
// con el mensaje y el código adecuados. Antes cada controlador repetía su propia versión de esto.
const manejar = (fn) => async (req, res, next) => {
  try { await fn(req, res); } catch (e) { next(e); }
};

// Responde en JSON lo que devuelve fn(req, body)
const json = (fn) => manejar(async (req, res) => res.json(await fn(req, req.body || {})));

module.exports = { manejar, json };
