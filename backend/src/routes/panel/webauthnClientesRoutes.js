// Asistencia con huella (permiso: opción "asistencias")
const express = require('express');
const router = express.Router();
const { requireOpcion } = require('../../middlewares/authMiddleware');
const huella = require('../../controllers/panel/huellaController');

router.post('/login-options', requireOpcion('asistencias'), huella.opcionesLogin);
router.post('/login-verify', requireOpcion('asistencias'), huella.verificarLogin);

module.exports = router;
