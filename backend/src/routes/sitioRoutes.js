// Sedes, Entrenadoras y Espacios (permisos: opciones "sedes", "entrenadoras" y "espacios" en Perfiles)
const express = require('express');
const router = express.Router();
const { requireOpcion } = require('../middlewares/authMiddleware');
const sitio = require('../controllers/sitioController');

// Sedes (la lista también la usa el formulario de Entrenadoras)
router.get('/sedes', requireOpcion('sedes', 'entrenadoras'), sitio.listarSedes);
router.post('/sedes', requireOpcion('sedes'), sitio.crearSede);
router.put('/sedes/:id', requireOpcion('sedes'), sitio.editarSede);
router.delete('/sedes/:id', requireOpcion('sedes'), sitio.eliminarSede);

// Entrenadoras
router.get('/entrenadoras', requireOpcion('entrenadoras'), sitio.listarEntrenadoras);
router.post('/entrenadoras', requireOpcion('entrenadoras'), sitio.crearEntrenadora);
router.put('/entrenadoras/:id', requireOpcion('entrenadoras'), sitio.editarEntrenadora);
router.delete('/entrenadoras/:id', requireOpcion('entrenadoras'), sitio.eliminarEntrenadora);

// Espacios (con fotos)
router.get('/espacios', requireOpcion('espacios'), sitio.listarEspacios);
router.post('/espacios', requireOpcion('espacios'), sitio.crearEspacio);
router.put('/espacios/:id', requireOpcion('espacios'), sitio.editarEspacio);
router.delete('/espacios/:id', requireOpcion('espacios'), sitio.eliminarEspacio);

module.exports = router;
