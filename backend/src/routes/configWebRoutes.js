// Logos y configuración de la web. Lectura pública (la usa la página web); escritura: Configuración o Gestión de Tienda
const express = require('express');
const router = express.Router();
const { requireOpcion } = require('../middlewares/authMiddleware');
const configWeb = require('../controllers/configWebController');

const puedeEditar = requireOpcion('configuracion', 'gestion_tienda');

router.get('/logos', configWeb.logos);
router.post('/logos/upload', puedeEditar, configWeb.subirLogo);
router.post('/logos/set_active', puedeEditar, configWeb.activarLogo);
router.delete('/logos/:filename', puedeEditar, configWeb.eliminarLogo);
router.get('/config_web', configWeb.leer);
router.post('/config_web', puedeEditar, configWeb.guardar);

// Datos del negocio: solo Configuración (los textos legales públicos los leen desde /api/publico/legal)
router.get('/empresa', requireOpcion('configuracion'), configWeb.empresa);
router.put('/empresa', requireOpcion('configuracion'), configWeb.guardarEmpresa);

// Facturación electrónica SUNAT: estado y envío manual de pendientes (el modo solo se cambia en el .env)
const facturacion = require('../services/facturacion');
const { json } = require('../utils/controlador');
router.get('/facturacion', requireOpcion('configuracion'), json(() => facturacion.estado()));
router.post('/facturacion/procesar', requireOpcion('configuracion'), json(() => facturacion.procesar()));

// Videos del inicio de la web (el archivo llega tal cual, sin base64; máximo 40 MB)
router.get('/videos_inicio', puedeEditar, configWeb.videos);
router.post('/videos_inicio', puedeEditar, express.raw({ type: ['video/mp4', 'video/webm'], limit: '40mb' }), configWeb.subirVideo);
router.put('/videos_inicio/activos', puedeEditar, configWeb.elegirVideos);
router.delete('/videos_inicio/:archivo', puedeEditar, configWeb.eliminarVideo);

module.exports = router;
