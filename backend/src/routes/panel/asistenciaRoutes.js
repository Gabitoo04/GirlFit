const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const asistenciaController = require('../../controllers/panel/asistenciaController');
const { requireOpcion } = require('../../middlewares/authMiddleware');

router.post('/registrar', requireOpcion('asistencias', 'asistencia_live'), asistenciaController.registrar);
router.get('/hoy', requireOpcion('asistencias', 'asistencia_live'), asistenciaController.listarHoy);
router.post('/:id/salida', requireOpcion('asistencias', 'asistencia_live'), asistenciaController.registrarSalida.bind(asistenciaController));

// El reconocimiento facial es en el servidor (sockets/asistenciaFacial.js):
// los patrones biométricos ya no se envían al navegador.
module.exports = router;
