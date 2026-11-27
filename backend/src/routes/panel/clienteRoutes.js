const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const clienteController = require('../../controllers/panel/clienteController');
const { requireOpcion } = require('../../middlewares/authMiddleware');

// El listado lo usan también los selectores de Asistencias, Membresías, Pagos y la tienda
router.get('/', requireOpcion('clientes', 'asistencias', 'membresias', 'pagos', 'productos'), clienteController.listar);
router.post('/', requireOpcion('clientes'), clienteController.crear);
router.put('/:id', requireOpcion('clientes'), clienteController.actualizar);
router.delete('/:id', requireOpcion('clientes'), clienteController.eliminar);

router.post('/:id/patrones', requireOpcion('clientes'), clienteController.agregarPatrones);
router.delete('/:id/patrones', requireOpcion('clientes'), clienteController.borrarPatrones);
router.delete('/:id/huellas', requireOpcion('clientes'), clienteController.borrarHuellas);
// Borrar todos sus datos personales a pedido de la clienta (derecho de cancelación, Ley 29733)
router.post('/:id/borrar-datos', requireOpcion('clientes'), clienteController.borrarDatosAPedido);
router.post('/:id/huellas/opciones', requireOpcion('clientes'), clienteController.opcionesHuella);
router.post('/:id/huellas', requireOpcion('clientes'), clienteController.agregarHuella);
router.get('/:id/ficha', requireOpcion('clientes'), clienteController.ficha);
router.get('/:id/historial', requireOpcion('clientes'), clienteController.historial);
// Foto de perfil que la clienta subió en su app (la ve recepción para reconocerla)
router.get('/:id/foto', requireOpcion('clientes', 'asistencias', 'membresias'), clienteController.fotoPerfil);
router.get('/:id/rutina', requireOpcion('clientes'), clienteController.rutina);

// Verificación del correo con código
router.post('/:id/correo/codigo', requireOpcion('clientes'), clienteController.enviarCodigoCorreo);
router.post('/:id/correo/verificar', requireOpcion('clientes'), clienteController.verificarCorreo);

// Consentimiento para datos biométricos (Ley 29733)
router.get('/consentimiento/texto', requireOpcion('clientes', 'inscripcion'), clienteController.textoConsentimiento);
router.get('/:id/consentimiento', requireOpcion('clientes'), clienteController.historialConsentimiento);
router.post('/:id/consentimiento', requireOpcion('clientes'), clienteController.otorgarConsentimiento);
router.post('/:id/consentimiento/revocar', requireOpcion('clientes'), clienteController.revocarConsentimiento);

// Apoderado de un menor: contacto, acceso a "Mi cuenta" y aviso con foto al ingresar
router.put('/:id/apoderado', requireOpcion('clientes'), clienteController.actualizarApoderado);
module.exports = router;
