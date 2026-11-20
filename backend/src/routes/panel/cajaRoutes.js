// Cierre de caja (permiso: opción "caja", se valida al montar el router en app.js)
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const caja = require('../../controllers/panel/cajaController');

router.get('/', caja.obtener);
router.get('/historial', caja.historial);
router.post('/cerrar', caja.cerrar);
router.post('/egresos', caja.registrarEgreso);
router.post('/egresos/:id/anular', caja.anularEgreso);
// Gastos del local (pestaña Gastos): lista del mes y foto del recibo
router.get('/gastos', caja.gastos);
router.post('/egresos/:id/foto', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/octet-stream'], limit: '12mb' }), caja.subirFotoEgreso);
router.get('/egresos/:id/foto', caja.verFotoEgreso);

module.exports = router;
