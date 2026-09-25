const express = require('express');
const router = express.Router();
const perfilController = require('../controllers/perfilController');
const { requireRole } = require('../middlewares/authMiddleware');

router.get('/opciones', requireRole('Admin'), perfilController.listarOpciones); // Debe ir antes de /:id si existiera
router.get('/', requireRole('Admin'), perfilController.listar);
router.post('/', requireRole('Admin'), perfilController.crear);
router.put('/:id', requireRole('Admin'), perfilController.actualizar);
router.delete('/:id', requireRole('Admin'), perfilController.eliminar);

module.exports = router;
