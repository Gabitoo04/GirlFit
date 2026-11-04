const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const authController = require('../../controllers/panel/authController');
const { limitarIntentos } = require('../../middlewares/limitarIntentos');

// Por IP, además del bloqueo por usuario (3 intentos) que ya aplica authService
const limiteLogin = limitarIntentos({
  nombre: 'login', maxFallos: 10, ventanaMs: 15 * 60 * 1000,
  mensaje: 'Demasiados intentos fallidos de inicio de sesión desde este equipo.'
});
const limiteRecuperacion = limitarIntentos({
  nombre: 'recuperacion', maxFallos: 10, ventanaMs: 15 * 60 * 1000,
  mensaje: 'Demasiados intentos de recuperación desde este equipo.'
});

router.post('/login', limiteLogin, authController.login);
router.post('/logout', authController.logout);
router.get('/session', authController.getSession);

router.post('/recuperar', limiteRecuperacion, authController.solicitarRecuperacion);
router.post('/verificar-codigo', limiteRecuperacion, authController.verificarCodigo);
router.post('/reset-password', limiteRecuperacion, authController.resetearContrasena);

module.exports = router;
