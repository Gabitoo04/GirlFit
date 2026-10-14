// "Mi cuenta" de las clientas: pedir código, ingresar, ver su resumen y salir
const miCuenta = require('../services/miCuentaService');
const { manejar } = require('../utils/controlador');

module.exports = {
  codigo: manejar(async (req, res) => res.json(await miCuenta.solicitarCodigo(req.body || {}, req.ip))),

  ingresar: manejar(async (req, res) => {
    const clienteId = await miCuenta.ingresar(req.body || {});
    const entrar = () => { req.session.clienteId = clienteId; }; // express-session la guarda al responder
    // Sesión nueva al ingresar (evita reutilizar un id de sesión previo). Si en este navegador hay personal
    // conectado al sistema, se conserva su sesión y solo se agrega la de la clienta.
    if (req.session.userId) entrar();
    else await new Promise((ok, mal) => req.session.regenerate((e) => (e ? mal(e) : (entrar(), ok()))));
    res.json(await miCuenta.resumen(clienteId));
  }),

  resumen: manejar(async (req, res) => {
    if (!req.session.clienteId) return res.status(401).json({ error: 'Ingresa con tu DNI para ver tu cuenta.' });
    res.json(await miCuenta.resumen(req.session.clienteId));
  }),

  salir: manejar(async (req, res) => {
    delete req.session.clienteId;
    res.json({ success: true });
  })
};
