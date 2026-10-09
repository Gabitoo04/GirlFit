const express = require('express');
const router = express.Router();
const ventaController = require('../controllers/ventaController');
const { requireOpcion } = require('../middlewares/authMiddleware');

router.post('/', requireOpcion('productos'), ventaController.procesar);
router.post('/online', requireOpcion('productos'), ventaController.procesarOnline.bind(ventaController));
router.get('/historial', requireOpcion('productos', 'historial_ventas'), ventaController.misCompras);

module.exports = router;
