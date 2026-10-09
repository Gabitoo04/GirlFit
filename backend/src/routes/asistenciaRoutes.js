const express = require('express');
const router = express.Router();
const asistenciaController = require('../controllers/asistenciaController');
const { requireOpcion } = require('../middlewares/authMiddleware');

router.post('/registrar', requireOpcion('asistencias', 'asistencia_live'), asistenciaController.registrar);
router.get('/hoy', requireOpcion('asistencias', 'asistencia_live'), asistenciaController.listarHoy);

// Datos biométricos: solo quien opera el escáner facial
router.get('/patrones', requireOpcion('asistencia_live'), asistenciaController.obtenerPatronesTodos);
module.exports = router;
