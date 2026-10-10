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

module.exports = router;
