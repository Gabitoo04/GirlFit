const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const catalogoController = require('../../controllers/panel/catalogoController');
const { requireOpcion } = require('../../middlewares/authMiddleware');

// Inscripción y Pagos necesitan leer los planes; solo Membresías los edita
router.get('/', requireOpcion('membresias', 'inscripcion', 'pagos'), catalogoController.getAll);
router.post('/', requireOpcion('membresias'), catalogoController.create);
router.put('/:id', requireOpcion('membresias'), catalogoController.update);
router.delete('/:id', requireOpcion('membresias'), catalogoController.delete);

module.exports = router;
