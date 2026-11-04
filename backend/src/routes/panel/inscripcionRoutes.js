const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const inscripcionController = require('../../controllers/panel/inscripcionController');

// Permiso: opción "inscripcion" (se valida al montar el router en app.js)
router.post('/', inscripcionController.inscribir);
// Huella con el lector del equipo, antes de guardar (queda en la sesión y se asocia al inscribir)
router.post('/huella/opciones', inscripcionController.opcionesHuella);
router.post('/huella', inscripcionController.leerHuella);

// Términos antes de aceptar: hoja para imprimir/firmar, cartel con QR y envío del código al correo
router.get('/terminos/pdf', inscripcionController.terminosPdf);
router.get('/terminos/cartel', inscripcionController.cartelTerminos);
router.get('/terminos/enlace', inscripcionController.enlaceTerminos);
router.post('/terminos/codigo', inscripcionController.codigoTerminos);

module.exports = router;
