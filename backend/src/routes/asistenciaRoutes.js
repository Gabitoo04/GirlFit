const express = require('express');
const router = express.Router();
const asistenciaController = require('../controllers/asistenciaController');
const { requireRole } = require('../middlewares/authMiddleware');

router.post('/registrar', requireRole('Admin', 'Recepcionista'), asistenciaController.registrar);
router.get('/hoy', requireRole('Admin', 'Recepcionista'), asistenciaController.listarHoy);


router.get('/patrones', asistenciaController.obtenerPatronesTodos);
module.exports = router;