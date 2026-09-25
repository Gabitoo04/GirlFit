const express = require('express');
const router = express.Router();
const webauthnController = require('../controllers/webauthnController');

router.post('/registro/opciones', webauthnController.registerGenerate);
router.post('/registro/verificar', webauthnController.registerVerify);
router.post('/login/opciones', webauthnController.authGenerate);
router.post('/login/verificar', webauthnController.authVerify);

module.exports = router;