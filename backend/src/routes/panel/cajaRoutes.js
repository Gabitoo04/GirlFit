// Cierre de caja (permiso: opción "caja", se valida al montar el router en app.js)
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const caja = require('../../controllers/panel/cajaController');

router.get('/', caja.obtener);
router.get('/historial', caja.historial);
router.post('/cerrar', caja.cerrar);
router.post('/egresos', caja.registrarEgreso);
router.post('/egresos/:id/anular', caja.anularEgreso);

module.exports = router;
