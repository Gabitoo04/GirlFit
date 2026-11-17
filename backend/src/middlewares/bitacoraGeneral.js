// =============================================
// GIRL FIT - Registro general de la bitácora (pedido de la dueña, 17/11/2026: "de todo lo que se hace en el sistema")
// =============================================
// Solo el sistema de gestión (pedido de la dueña): lo que hace el personal con su sesión del panel. Lo de la página web,
// la app de las clientas y el portal del repartidor NO va a la bitácora.
// Cada petición del personal que cambia algo (POST, PUT, PATCH, DELETE) y termina bien queda en la bitácora. Si el módulo
// ya anotó su propio registro (con el detalle "antes / después"), no se repite; si no, se anota aquí uno general.
// No guarda el cuerpo de la petición (contraseñas, fotos): solo qué se hizo y dónde.
const bitacora = require('../services/bitacoraService');

// Lo muy repetitivo o que no cambia nada: no se anota
const EXCLUIDAS = [
  /^\/api\/facial\/analizar/, /cotizar$/, /\/revisar$/, /\/pasarela\/tokenizar/, /^\/api\/notificaciones/,
  /^\/api\/login$/, /^\/api\/logout$/ // el ingreso y la salida ya se anotan (LOGIN / LOGOUT)
];
const VERBO = { POST: 'Registró', PUT: 'Modificó', PATCH: 'Modificó', DELETE: 'Eliminó' };
const MODULO = {
  config_web: 'gestion_tienda', logos: 'gestion_tienda', aforo: 'gestion_tienda', videos_inicio: 'gestion_tienda',
  empresa: 'configuracion', equipos: 'configuracion', facturacion: 'configuracion', seguridad: 'configuracion',
  personal: 'usuarios', 'mi-perfil': 'usuarios', bitacora: 'auditoria'
};

function moduloDe(ruta) {
  const partes = ruta.replace(/^\/api\//, '').split('/');
  return MODULO[partes[0]] || partes[0] || null;
}

module.exports = function bitacoraGeneral(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) || !req.path.startsWith('/api/')) return next();
  if (/^\/api\/(publico|repartidor)\//.test(req.path)) return next(); // web, app y portal del repartidor: fuera
  const marca = { anotado: false };
  res.on('finish', () => {
    if (marca.anotado || res.statusCode >= 400 || EXCLUIDAS.some(r => r.test(req.path))) return;
    if (!req.session || !req.session.userId) return; // solo el personal del panel
    const ruta = req.path.replace(/\/\d+(?=\/|$)/g, '/:id');
    const id = (req.path.match(/\/(\d+)(?=\/|$)/) || [])[1];
    const descripcion = `${VERBO[req.method]} en ${ruta.replace(/^\/api\//, '').replace(/\//g, ' › ')}${id ? ` (registro #${id})` : ''}`;
    const extra = { modulo: moduloDe(req.path), entidad_id: id ? Number(id) : null, detalle: { ruta: `${req.method} ${ruta}` } };
    bitacora.desdeReq(req, 'OPERACION', descripcion, extra).catch(() => {});
  });
  bitacora.peticion.run(marca, next);
};
