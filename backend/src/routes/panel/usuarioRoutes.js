const express = require('express');
const router = express.Router();
const usuarioController = require('../../controllers/panel/usuarioController');

// Permiso: opción "usuarios" (se valida al montar el router en app.js)
router.get('/', usuarioController.listar);
router.post('/', usuarioController.crear);
router.put('/:id', usuarioController.actualizar);
router.delete('/:id', usuarioController.eliminar);

module.exports = router;
