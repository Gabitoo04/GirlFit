// Reportes (permiso: opción "reportes", se valida al montar el router en app.js)
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const reportes = require('../../controllers/panel/reportesController');

router.get('/ingresos', reportes.ingresos);
router.get('/productos', reportes.productos);
router.get('/asistencias', reportes.asistencias);
router.get('/por-vencer', reportes.porVencer);
router.get('/inactivas', reportes.inactivas);
router.get('/retencion', reportes.retencion);
router.get('/no-renovaron', reportes.noRenovaron);
router.get('/:reporte/exportar', reportes.exportar);
router.post('/vencimientos/:membresiaId/recordar', reportes.recordarVencimiento);

module.exports = router;
