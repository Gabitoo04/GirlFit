const express = require('express');
const router = express.Router();
const clienteController = require('../controllers/clienteController');
const { requireRole } = require('../middlewares/authMiddleware');
// Reutilizamos la función de middleware requireRole del server original si es posible,
// o si no, definiremos un authMiddleware limpio aquí pronto.
// Por ahora, asumimos que este router será inyectado en server.js 
// donde requireRole es un middleware global o lo extraemos después.

router.get('/', clienteController.listar);
router.post('/', clienteController.crear);
router.put('/:id', clienteController.actualizar);
router.delete('/:id', clienteController.eliminar);


router.post('/:id/patrones', requireRole('Admin', 'Recepcionista'), clienteController.agregarPatrones);
router.delete('/:id/patrones', requireRole('Admin', 'Recepcionista'), clienteController.borrarPatrones);
router.delete('/:id/huellas', requireRole('Admin', 'Recepcionista'), clienteController.borrarHuellas);
module.exports = router;
