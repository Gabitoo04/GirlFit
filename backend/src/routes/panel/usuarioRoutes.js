const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const usuarioController = require('../../controllers/panel/usuarioController');
const huellaPersonal = require('../../controllers/panel/huellaPersonalController');

// Permiso: opción "usuarios" (se valida al montar el router en app.js)
router.get('/', usuarioController.listar);
router.post('/', usuarioController.crear);
router.put('/:id', usuarioController.actualizar);
router.delete('/:id', usuarioController.eliminar);

// Huella para marcar el turno: 1) opciones (con la autorización de la trabajadora)  2) el lector respondió  3) quitarla
router.post('/:id/huella/opciones', huellaPersonal.opciones);
router.post('/:id/huella', huellaPersonal.guardar);
router.delete('/:id/huella', huellaPersonal.quitar);

module.exports = router;
