// Página web pública: catálogo, verificación de correo y cobros en línea
const web = require('../services/webService');
const sitio = require('../services/sitioService');
const pasarela = require('../services/pasarela');
const verificacion = require('../services/verificacionCorreoService');
const pendientes = require('../services/pagosPendientesService');

const responder = (fn) => async (req, res, next) => { try { res.json(await fn(req, req.body || {})); } catch (e) { next(e); } };

module.exports = {
  planes: responder(() => web.planes()),
  productos: responder(() => web.productos()),
  sedes: responder(() => sitio.listarSedes({ publicas: true })),
  entrenadoras: responder(() => sitio.listarEntrenadoras({ publicas: true })),
  espacios: responder(() => sitio.listarEspacios({ publicas: true })),
  carrusel: responder(() => require('../services/carruselService').publicas()),
  legal: responder(() => require('../services/legalService').publico()),

  configPasarela: responder(() => pasarela.configPublica()),
  tokenizar: responder((req, body) => pasarela.tokenizar(body)),

  consultarSocia: responder((req, body) => web.consultarSocia(body)),
  solicitarCodigo: responder((req, body) => verificacion.solicitar(body.correo, req.ip)),
  verificarCodigo: responder((req, body) => verificacion.verificar(body.correo, body.codigo)),

  inscribir: responder((req, body) => web.inscribir(body, req.ip)),
  renovar: responder((req, body) => web.renovar(body)),
  comprar: responder((req, body) => web.comprar(body)),

  // Aviso de Mercado Pago: si algo falla responde 500 y Mercado Pago lo reintenta más tarde
  webhookMercadoPago: responder((req, body) => pendientes.notificacionMercadoPago({ query: req.query, body, headers: req.headers }))
};
