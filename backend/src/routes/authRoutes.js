const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');

router.post('/login', authController.login);
router.post('/login/2fa', authController.verifyLogin2FA);
router.get('/2fa/setup', authController.setup2FA);
router.post('/2fa/verify-setup', authController.verifySetup2FA);
router.post('/logout', authController.logout);
router.get('/session', authController.getSession);

router.post('/recuperar', authController.solicitarRecuperacion);
router.post('/verificar-codigo', authController.verificarCodigo);
router.post('/reset-password', authController.resetearContrasena);

module.exports = router;
