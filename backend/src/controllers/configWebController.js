// Logos y configuración de la página web
const configWeb = require('../services/configWebService');
const bitacoraService = require('../services/bitacoraService');

const accion = (fn) => async (req, res, next) => { try { res.json(await fn(req)); } catch (e) { next(e); } };
const registro = (req, texto) => bitacoraService.desdeReq(req, 'MODIFICACION', texto, { modulo: 'gestion_tienda', entidad: 'config_web' });

module.exports = {
  logos: accion(() => configWeb.listarLogos()),
  subirLogo: accion(async (req) => { const filename = configWeb.subirLogo(req.body.logo_base64); await registro(req, `Subió el logo ${filename}`); return { success: true, filename }; }),
  activarLogo: accion(async (req) => { configWeb.activarLogo(req.body.filename); await registro(req, `Activó el logo ${req.body.filename}`); return { success: true }; }),
  eliminarLogo: accion(async (req) => { configWeb.eliminarLogo(req.params.filename); await registro(req, `Eliminó el logo ${req.params.filename}`); return { success: true }; }),
  leer: accion(() => configWeb.leer()),
  guardar: accion(async (req) => { configWeb.guardar(req.body); await registro(req, 'Actualizó los enlaces y el contacto de la página web'); return { success: true }; })
};
