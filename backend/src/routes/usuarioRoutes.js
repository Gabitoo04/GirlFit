const express = require('express');
const router = express.Router();
const usuarioController = require('../controllers/usuarioController');
const { requireRole } = require('../middlewares/authMiddleware');

// Solo Admin puede ver, crear, editar o borrar al Staff
router.get('/', requireRole('Admin'), usuarioController.listar);
router.post('/', requireRole('Admin'), usuarioController.crear);
router.put('/:id', requireRole('Admin'), usuarioController.actualizar);
router.delete('/:id', requireRole('Admin'), usuarioController.eliminar);

module.exports = router;
