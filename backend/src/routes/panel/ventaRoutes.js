const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const ventaController = require('../../controllers/panel/ventaController');
const { requireOpcion } = require('../../middlewares/authMiddleware');

router.post('/', requireOpcion('productos'), ventaController.procesar);
// Precio del carrito para la clienta elegida (con el descuento de socia si tiene membresía vigente)
router.post('/cotizar', requireOpcion('productos'), ventaController.cotizar);
router.get('/pedidos-web', requireOpcion('productos', 'historial_ventas', 'tienda_online'), ventaController.pedidosWeb);
router.post('/:id/entregar', requireOpcion('productos', 'historial_ventas', 'tienda_online'), ventaController.entregar);
router.post('/:id/enviar', requireOpcion('productos', 'historial_ventas'), ventaController.enviar);
router.get('/delivery/config', requireOpcion('productos', 'historial_ventas', 'gestion_tienda'), ventaController.configDelivery);
router.put('/delivery/config', requireOpcion('gestion_tienda'), ventaController.configDelivery);
// Tienda online: todos los pedidos de la web y la app del período, con su resumen
router.get('/online', requireOpcion('tienda_online'), async (req, res, next) => {
  try { res.json(await require('../../services/tiendaOnlineService').pedidos(req.query)); } catch (e) { next(e); }
});
router.get('/historial', requireOpcion('productos', 'historial_ventas'), ventaController.misCompras);

module.exports = router;
