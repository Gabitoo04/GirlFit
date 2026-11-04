// Reconocimiento facial para el registro (la asistencia en vivo usa WebSocket)
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const { requireOpcion } = require('../../middlewares/authMiddleware');
const facial = require('../../controllers/panel/facialController');

router.get('/estado', requireOpcion('inscripcion', 'clientes', 'asistencia_live'), facial.estado);
router.post('/analizar', requireOpcion('inscripcion', 'clientes'),
  express.raw({ type: ['image/jpeg', 'application/octet-stream'], limit: '3mb' }), facial.analizar);

module.exports = router;
