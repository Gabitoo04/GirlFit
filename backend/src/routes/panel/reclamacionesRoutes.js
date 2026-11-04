// Libro de Reclamaciones (permiso: opción "reclamaciones" en Perfiles). El registro público está en publicoRoutes.
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const reclamaciones = require('../../controllers/panel/reclamacionController');

router.get('/', reclamaciones.listar);
router.put('/:id/respuesta', reclamaciones.responder);

module.exports = router;
