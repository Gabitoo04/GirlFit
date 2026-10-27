// Sedes, Entrenadoras, Espacios y Carrusel del inicio (permisos: opciones del mismo nombre en Perfiles)
const express = require('express');
const router = express.Router();
const { requireOpcion } = require('../../middlewares/authMiddleware');
const sitio = require('../../controllers/panel/sitioController');

// Sedes (la lista también la usa el formulario de Entrenadoras)
router.get('/sedes', requireOpcion('sedes', 'entrenadoras', 'espacios'), sitio.listarSedes);
router.post('/sedes', requireOpcion('sedes'), sitio.crearSede);
router.put('/sedes/:id', requireOpcion('sedes'), sitio.editarSede);
router.delete('/sedes/:id', requireOpcion('sedes'), sitio.eliminarSede);

// Entrenadoras
router.get('/entrenadoras', requireOpcion('entrenadoras'), sitio.listarEntrenadoras);
router.get('/entrenadoras/cuentas', requireOpcion('entrenadoras'), sitio.cuentasEntrenadoras); // a quién avisar sus solicitudes
router.post('/entrenadoras', requireOpcion('entrenadoras'), sitio.crearEntrenadora);
router.put('/entrenadoras/:id', requireOpcion('entrenadoras'), sitio.editarEntrenadora);
router.delete('/entrenadoras/:id', requireOpcion('entrenadoras'), sitio.eliminarEntrenadora);

// Espacios (con fotos)
router.get('/espacios', requireOpcion('espacios'), sitio.listarEspacios);
router.post('/espacios', requireOpcion('espacios'), sitio.crearEspacio);
router.put('/espacios/:id', requireOpcion('espacios'), sitio.editarEspacio);
router.delete('/espacios/:id', requireOpcion('espacios'), sitio.eliminarEspacio);

// Carrusel del inicio (diapositivas y ofertas automáticas)
const carrusel = require('../../controllers/panel/carruselController');
router.get('/carrusel', requireOpcion('carrusel'), carrusel.listar);
router.post('/carrusel', requireOpcion('carrusel'), carrusel.crear);
router.put('/carrusel/ofertas', requireOpcion('carrusel'), carrusel.ofertasAutomaticas);
router.put('/carrusel/:id', requireOpcion('carrusel'), carrusel.editar);
router.delete('/carrusel/:id', requireOpcion('carrusel'), carrusel.eliminar);

module.exports = router;
