const express = require('express');
const router = express.Router();
const clienteController = require('../controllers/clienteController');
// Reutilizamos la función de middleware requireRole del server original si es posible,
// o si no, definiremos un authMiddleware limpio aquí pronto.
// Por ahora, asumimos que este router será inyectado en server.js 
// donde requireRole es un middleware global o lo extraemos después.

router.get('/', clienteController.listar);
router.post('/', clienteController.crear);
router.put('/:id', clienteController.actualizar);
router.delete('/:id', clienteController.eliminar);

module.exports = router;
