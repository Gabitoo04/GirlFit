// Solicitudes para entrenar que envían las clientas desde la web (módulo Solicitudes del panel)
const express = require('express');
const router = express.Router();
const solicitudes = require('../../controllers/panel/solicitudesController');

router.get('/', solicitudes.listar);
router.put('/:id', solicitudes.responder);

module.exports = router;
