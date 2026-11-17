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
router.get('/facturacion', requireOpcion('configuracion'), json(() => facturacion.estado()));
router.post('/facturacion/procesar', requireOpcion('configuracion'), json(() => facturacion.procesar()));

// Videos del inicio de la web (el archivo llega tal cual, sin base64; máximo 40 MB)
router.get('/videos_inicio', puedeEditar, configWeb.videos);
router.post('/videos_inicio', puedeEditar, express.raw({ type: ['video/mp4', 'video/webm'], limit: '40mb' }), configWeb.subirVideo);
router.put('/videos_inicio/activos', puedeEditar, configWeb.elegirVideos);
router.delete('/videos_inicio/:archivo', puedeEditar, configWeb.eliminarVideo);

module.exports = router;
