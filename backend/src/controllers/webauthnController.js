const bitacoraService = require('../services/bitacoraService');
const webauthnService = require('../services/webauthnService');

class WebAuthnController {
  async registerGenerate(req, res) {
    if (!req.session.userId) return res.status(401).json({ error: 'Debes iniciar sesión con contraseña primero.' });
    try {
      const options = await webauthnService.generateRegistration({ id: req.session.userId, correo: req.session.userCorreo }, req);
      res.json(options);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  }

  async registerVerify(req, res) {
    if (!req.session.userId) return res.status(401).json({ error: 'No autorizado.' });
    try {
      const expectedChallenge = req.session.currentChallenge;
      const verification = await webauthnService.verifyRegistration({ id: req.session.userId }, req.body, expectedChallenge, req);
      if (verification.verified) {
        req.session.currentChallenge = undefined;
        res.json({ verified: true });
      } else {
        res.status(400).json({ error: 'Verificación fallida.' });
      }
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  }

  async authGenerate(req, res) {
    try {
      const correo = req.body.correo || req.body.email;
      const options = await webauthnService.generateAuth(correo, req);
      req.session.loginCorreo = correo;
      res.json(options);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  }

  async authVerify(req, res) {
    try {
      const correo = req.session.loginCorreo;
      const response = req.body;
      const expectedChallenge = req.session.currentChallenge;
      const { verified, user } = await webauthnService.verifyAuth(correo, response, expectedChallenge, req);
      
      if (verified) {
        req.session.currentChallenge = undefined;
        req.session.userId = user.id;
        req.session.userNombre = user.nombre;
        req.session.userCorreo = user.correo;
        req.session.userPerfil = user.perfil;
        await bitacoraService.registrar(user.id, 'LOGIN', 'El usuario inició sesión con biometría.');
        res.json({ success: true, redirect: 'dashboard.html' });
      } else {
        res.status(400).json({ error: 'Verificación biométrica fallida.' });
      }
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  }
}
module.exports = new WebAuthnController();