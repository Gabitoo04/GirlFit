// Asistencia con huella (WebAuthn): el desafío de un solo uso se guarda en la sesión
const huella = require('../../services/huellaService');

// El dominio se toma de la petición: funciona en localhost, por IP o por túnel
const rpID = (req) => req.hostname;
const origin = (req) => `${req.protocol}://${req.get('host')}`;

module.exports = {
  rpID, origin, // también los usan el registro de huellas en Clientes e Inscripción

  async opcionesLogin(req, res, next) {
    try {
      const opciones = await huella.opcionesLogin(rpID(req));
      req.session.webauthnLogin = opciones.challenge;
      res.json(opciones);
    } catch (e) { next(e); }
  },

  async verificarLogin(req, res, next) {
    try {
      const challenge = req.session.webauthnLogin;
      req.session.webauthnLogin = undefined; // un solo uso
      const r = await huella.verificarLogin({ respuesta: req.body, challenge, origin: origin(req), rpID: rpID(req) });
      res.json({ success: true, ...r });
    } catch (e) { next(e); }
  }
};
