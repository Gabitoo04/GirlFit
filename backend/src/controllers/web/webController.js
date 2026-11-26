// Página web pública: catálogo, verificación de correo y cobros en línea
const web = require('../../services/webService');
const sitio = require('../../services/sitioService');
const pasarela = require('../../services/pasarela');
const verificacion = require('../../services/verificacionCorreoService');
const pendientes = require('../../services/pagosPendientesService');

const { json: responder } = require('../../utils/controlador');

module.exports = {
  planes: responder(() => web.planes()),
  productos: responder((req) => web.productos({ base: require('../../services/fotosPublicasService').baseDe(req) })),
  sedes: responder(() => sitio.listarSedes({ publicas: true })),
  entrenadoras: responder(() => sitio.listarEntrenadoras({ publicas: true })),
  espacios: responder(() => sitio.listarEspacios({ publicas: true })),
  carrusel: responder(() => require('../../services/carruselService').publicas()),
  fotoProducto: require('../../services/fotosPublicasService').servirProducto,
  fotoCarrusel: require('../../services/fotosPublicasService').servirCarrusel,
  fotoEntrenadora: require('../../services/fotosPublicasService').servirEntrenadora,
  fotoEspacio: require('../../services/fotosPublicasService').servirEspacio,
  legal: responder(() => require('../../services/legalService').publico()),

  configPasarela: responder(() => pasarela.configPublica()),
  tokenizar: responder((req, body) => pasarela.tokenizar(body)),

  consultarSocia: responder((req, body) => web.consultarSocia(body)),
  solicitarCodigo: responder((req, body) => verificacion.solicitar(body.correo, req.ip, { publico: true })),
  verificarCodigo: responder((req, body) => verificacion.verificar(body.correo, body.codigo)),

  inscribir: responder((req, body) => web.inscribir(body, req.ip)),
  // Antes de pedir la tarjeta: nombres y fecha con RENIEC, correo verificado, que no sea socia (sin cobrar)
  revisarInscripcion: responder((req, body) => web.precioInscripcion(body)), // también dice el precio final (descuento de invitada)
  renovar: responder((req, body) => web.renovar(body)),
  comprar: responder((req, body) => web.comprar(body)),
  cotizarPedido: responder((req, body) => web.cotizarPedido(body)),
  delivery: responder(() => require('../../services/deliveryService').config()),
  // Calle y distrito del punto que la clienta marcó en el mapa (se llenan solos en el formulario)
  direccion: responder((req) => require('../../services/direccionService').deUnPunto(req.query.lat, req.query.lng)),
  // Al revés: el punto del mapa de la dirección escrita (el pin se mueve solo)
  buscarDireccion: responder((req) => require('../../services/direccionService').deUnaDireccion(req.query.direccion, req.query.distrito)),
  sugerirDireccion: responder((req) => require('../../services/direccionService').sugerir(req.query.q, req.query.lat, req.query.lng)),
  centroMapa: responder(() => require('../../services/direccionService').centro()),

  // Aviso de Mercado Pago: si algo falla responde 500 y Mercado Pago lo reintenta más tarde
  webhookMercadoPago: responder((req, body) => pendientes.notificacionMercadoPago({ query: req.query, body, headers: req.headers }))
};
