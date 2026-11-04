// Actividad reciente (permiso: opción "dashboard", se valida al montar el router en app.js)
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const bitacora = require('../../controllers/panel/bitacoraController');

router.get('/reciente', bitacora.reciente);

module.exports = router;
