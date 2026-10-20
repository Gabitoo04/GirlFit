const express = require('express');
const router = express.Router();
const ventaController = require('../../controllers/panel/ventaController');
const { requireOpcion } = require('../../middlewares/authMiddleware');

router.post('/', requireOpcion('productos'), ventaController.procesar);
router.get('/pedidos-web', requireOpcion('productos', 'historial_ventas'), ventaController.pedidosWeb);
router.post('/:id/entregar', requireOpcion('productos', 'historial_ventas'), ventaController.entregar);
router.get('/historial', requireOpcion('productos', 'historial_ventas'), ventaController.misCompras);

module.exports = router;
