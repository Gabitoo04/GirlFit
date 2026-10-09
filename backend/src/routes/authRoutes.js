const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { limitarIntentos } = require('../middlewares/limitarIntentos');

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
router.post('/login/2fa', limiteLogin, authController.verifyLogin2FA);
router.get('/2fa/setup', authController.setup2FA);
router.post('/2fa/verify-setup', limiteLogin, authController.verifySetup2FA);
router.post('/logout', authController.logout);
router.get('/session', authController.getSession);

router.post('/recuperar', limiteRecuperacion, authController.solicitarRecuperacion);
router.post('/verificar-codigo', limiteRecuperacion, authController.verificarCodigo);
router.post('/reset-password', limiteRecuperacion, authController.resetearContrasena);

module.exports = router;
