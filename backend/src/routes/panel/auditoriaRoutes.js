// Módulo de Auditoría (permiso: opción "auditoria", se valida al montar el router en app.js)
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const auditoria = require('../../controllers/panel/auditoriaController');

router.get('/actividad', auditoria.actividad);
router.get('/actividad/filtros', auditoria.filtrosActividad);
router.get('/actividad/exportar', auditoria.exportarActividad);
router.get('/pagos', auditoria.pagos);
router.get('/pagos/:id/verificar', auditoria.verificarPago);
router.get('/transacciones', auditoria.transacciones); // incluye los cobros rechazados
router.get('/caja', auditoria.monitorCaja); // ingresos por medio, egresos, anulados y cierres

module.exports = router;
