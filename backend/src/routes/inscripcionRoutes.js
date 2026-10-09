const express = require('express');
const router = express.Router();
const inscripcionController = require('../controllers/inscripcionController');

// Permiso: opción "inscripcion" (se valida al montar el router en app.js)
router.post('/', inscripcionController.inscribir);
router.post('/online', inscripcionController.inscribirOnline);

module.exports = router;
