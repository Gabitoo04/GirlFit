// Asistencia del personal (permiso: opción "usuarios"): entradas, salidas y horas por trabajador
const express = require('express');
const router = express.Router();
const personal = require('../services/asistenciaPersonalService');
const { json } = require('../utils/controlador');

router.get('/', json((req) => personal.listar(req.query)));
router.get('/vinculados', json(() => personal.vinculados()));

module.exports = router;
