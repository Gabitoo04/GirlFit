// Logos y configuración de la web. Lectura pública (la usa la página web); escritura: solo Gestión de Tienda
// (Página web → Inicio y contacto). Antes también "Configuración", pero ahí ya no se editan: con ese permiso alguien
// podía cambiar el número de Yape del gimnasio o el contacto de la web sin tener acceso a esa pantalla.
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const { requireOpcion } = require('../../middlewares/authMiddleware');
const configWeb = require('../../controllers/panel/configWebController');

const puedeEditar = requireOpcion('gestion_tienda');

router.get('/logos', configWeb.logos);
router.post('/logos/upload', puedeEditar, configWeb.subirLogo);
router.post('/logos/set_active', puedeEditar, configWeb.activarLogo);
router.delete('/logos/:filename', puedeEditar, configWeb.eliminarLogo);
router.get('/config_web', configWeb.leer);
router.post('/config_web', puedeEditar, configWeb.guardar);

// Datos del negocio: solo Configuración (los textos legales públicos los leen desde /api/publico/legal)
router.get('/empresa', requireOpcion('configuracion'), configWeb.empresa);
router.put('/empresa', requireOpcion('configuracion'), configWeb.guardarEmpresa);

const { json } = require('../../utils/controlador');

// Aforo en la web (Gestión de Tienda): mostrar u ocultar, capacidad y duración promedio de la visita
const aforo = require('../../services/aforoService');
router.get('/aforo', puedeEditar, json(async () => ({ ...aforo.ajustes(), ahora: await aforo.estado() })));
router.put('/aforo', puedeEditar, json(async (req, body) => {
  const r = aforo.guardar(body);
  await require('../../services/bitacoraService').desdeReq(req, 'MODIFICACION', `Aforo en la web: ${r.activo ? 'visible' : 'oculto'}, máximo ${r.maximo} personas, visita de ${r.minutos} min`, { modulo: 'gestion_tienda', entidad: 'config_web' });
  return r;
}));

// Facturación electrónica SUNAT: estado y envío manual de pendientes (el modo solo se cambia en el .env)
const facturacion = require('../../services/facturacion');
const configWebService = require('../../services/configWebService');
router.get('/facturacion', requireOpcion('configuracion'), json(() => facturacion.estado()));
// Comprobantes: serie de la nota de venta y datos de las boletas electrónicas (los del .env si aún no se guardaron)
router.get('/comprobantes', requireOpcion('configuracion'), json(() => {
  const c = facturacion.config();
  return { nota_serie: configWebService.leerComprobantes().nota_serie,
    boleta: { modo: c.modo, desde: c.desde, serie_boleta: c.serie_boleta, serie_nota: c.serie_nota, primer_numero: c.primer_numero, igv: c.igv,
      emision: c.emision, facturas: c.facturas, serie_factura: c.serie_factura, serie_nota_factura: c.serie_nota_factura, dias_canje: c.dias_canje } };
}));
router.put('/comprobantes', requireOpcion('configuracion'), json(async (req) => {
  const r = configWebService.guardarComprobantes(req.body);
  const MODO = { desactivado: 'apagadas', pruebas: 'en pruebas', produccion: 'en producción' };
  await require('../../services/bitacoraService').desdeReq(req, 'MODIFICACION',
    `Actualizó los comprobantes: nota de venta ${r.nota_serie}-, boletas electrónicas ${MODO[r.boleta.modo]}${r.boleta.modo === 'desactivado' ? '' : ` (series ${r.boleta.serie_boleta} y ${r.boleta.serie_nota}, desde el ${r.boleta.desde})`}`,
    { modulo: 'configuracion', entidad: 'config_web' });
  return r;
}));
router.post('/facturacion/procesar', requireOpcion('configuracion'), json(() => facturacion.procesar()));

// Videos del inicio de la web (el archivo llega tal cual, sin base64; máximo 40 MB)
router.get('/videos_inicio', puedeEditar, configWeb.videos);
router.post('/videos_inicio', puedeEditar, express.raw({ type: ['video/mp4', 'video/webm'], limit: '40mb' }), configWeb.subirVideo);
router.put('/videos_inicio/activos', puedeEditar, configWeb.elegirVideos);
router.delete('/videos_inicio/:archivo', puedeEditar, configWeb.eliminarVideo);

module.exports = router;
