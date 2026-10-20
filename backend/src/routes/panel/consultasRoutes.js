// Consultas externas (permiso: opción "inscripcion", se valida al montar el router en app.js)
const express = require('express');
const router = express.Router();
const consulta = require('../../controllers/panel/consultaController');

router.get('/dni/:numero', consulta.dni);

module.exports = router;
