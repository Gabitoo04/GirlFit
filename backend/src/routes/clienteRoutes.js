const express = require('express');
const router = express.Router();
const clienteController = require('../controllers/clienteController');
const { requireOpcion } = require('../middlewares/authMiddleware');

// El listado lo usan también los selectores de Asistencias, Membresías, Pagos y la tienda
router.get('/', requireOpcion('clientes', 'asistencias', 'membresias', 'pagos', 'productos'), clienteController.listar);
router.post('/', requireOpcion('clientes'), clienteController.crear);
router.put('/:id', requireOpcion('clientes'), clienteController.actualizar);
router.delete('/:id', requireOpcion('clientes'), clienteController.eliminar);

router.post('/:id/patrones', requireOpcion('clientes'), clienteController.agregarPatrones);
router.delete('/:id/patrones', requireOpcion('clientes'), clienteController.borrarPatrones);
router.delete('/:id/huellas', requireOpcion('clientes'), clienteController.borrarHuellas);
router.post('/:id/huellas', requireOpcion('clientes'), clienteController.agregarHuellaSimulada);
module.exports = router;
