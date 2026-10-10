// Página web pública: catálogo, verificación de correo y cobros en línea
const web = require('../services/webService');
const sitio = require('../services/sitioService');
const pasarela = require('../services/pasarela');
const verificacion = require('../services/verificacionCorreoService');

const responder = (fn) => async (req, res, next) => { try { res.json(await fn(req, req.body || {})); } catch (e) { next(e); } };

module.exports = {
  planes: responder(() => web.planes()),
  productos: responder(() => web.productos()),
  sedes: responder(() => sitio.listarSedes({ publicas: true })),
  entrenadoras: responder(() => sitio.listarEntrenadoras({ publicas: true })),

  configPasarela: responder(() => pasarela.configPublica()),
  tokenizar: responder((req, body) => pasarela.tokenizar(body)),

  consultarSocia: responder((req, body) => web.consultarSocia(body)),
  solicitarCodigo: responder((req, body) => verificacion.solicitar(body.correo, req.ip)),
  verificarCodigo: responder((req, body) => verificacion.verificar(body.correo, body.codigo)),

  inscribir: responder((req, body) => web.inscribir(body, req.ip)),
  renovar: responder((req, body) => web.renovar(body)),
  comprar: responder((req, body) => web.comprar(body))
};
