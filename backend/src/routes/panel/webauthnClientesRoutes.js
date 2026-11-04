// Asistencia con huella (permiso: opción "asistencias")
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const { requireOpcion } = require('../../middlewares/authMiddleware');
const huella = require('../../controllers/panel/huellaController');

router.post('/login-options', requireOpcion('asistencias'), huella.opcionesLogin);
router.post('/login-verify', requireOpcion('asistencias'), huella.verificarLogin);
// Alguien del personal puso su huella: iniciar o terminar su turno, o entrenar (contrato en planta o socia)
router.post('/personal', requireOpcion('asistencias'), huella.accionPersonal);

module.exports = router;
