// Cierre de caja (permiso: opción "caja", se valida al montar el router en app.js)
const express = require('express');
const router = express.Router();
const caja = require('../../controllers/panel/cajaController');

router.get('/', caja.obtener);
router.get('/historial', caja.historial);
router.post('/cerrar', caja.cerrar);

module.exports = router;
