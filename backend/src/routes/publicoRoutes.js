// =============================================
// GIRL FIT - API pública de la página web (sin login)
// =============================================
// Solo expone lo necesario: planes y productos activos, y los cobros en línea.
// Límites por IP: pocas identificaciones fallidas (evita adivinar DNIs) y pocos pagos por minuto.
const express = require('express');
const router = express.Router();
const web = require('../services/webService');
const { obtenerPasarela } = require('../services/pasarela');
const { limitarIntentos } = require('../middlewares/limitarIntentos');

// Límites ajustables en el .env (las pruebas automáticas los suben)
const MAX_FALLOS = Number(process.env.WEB_LIMITE_FALLOS) || 15;
const MAX_PAGOS = Number(process.env.WEB_LIMITE_PAGOS) || 10;
const limiteFallos = limitarIntentos({ nombre: 'web-publica', maxFallos: MAX_FALLOS, ventanaMs: 15 * 60 * 1000, mensaje: 'Demasiados intentos desde tu conexión.' });

// Máximo de solicitudes de pago por IP (aprobadas o no)
function limitePagos(max, ventanaMs) {
  const registro = new Map();
  setInterval(() => { const t = Date.now(); for (const [ip, r] of registro) if (t - r.desde > ventanaMs) registro.delete(ip); }, ventanaMs).unref();
  return (req, res, next) => {
    const ip = req.ip || 'desconocida', t = Date.now();
    let r = registro.get(ip);
    if (!r || t - r.desde > ventanaMs) { r = { n: 0, desde: t }; registro.set(ip, r); }
    if (++r.n > max) return res.status(429).json({ error: 'Demasiados pagos seguidos desde tu conexión. Espera unos minutos.' });
    next();
  };
}
const limiteCobros = limitePagos(MAX_PAGOS, 10 * 60 * 1000);

const responder = (fn) => async (req, res, next) => { try { res.json(await fn(req)); } catch (e) { next(e); } };

router.get('/planes', responder(() => web.planes()));
router.get('/productos', responder(() => web.productos()));
const sitio = require('../services/sitioService');
router.get('/sedes', responder(() => sitio.listarSedes({ publicas: true })));
router.get('/entrenadoras', responder(() => sitio.listarEntrenadoras({ publicas: true })));

// Pasarela: datos públicos para el formulario de pago
router.get('/pasarela/config', responder(async () => {
  const p = obtenerPasarela();
  const modoPrueba = p.esModoPrueba ? await p.esModoPrueba() : !!p.modoPrueba;
  return { proveedor: p.nombre, modo_prueba: modoPrueba, ...(p.configPublica ? p.configPublica() : {}), datos_prueba: modoPrueba && p.datosDePrueba ? p.datosDePrueba() : null };
}));
// Solo el simulador tokeniza en el servidor (acepta únicamente tarjetas de prueba)
router.post('/pasarela/tokenizar', limiteFallos, (req, res, next) => {
  try {
    const p = obtenerPasarela();
    if (!p.tokenizar) return res.status(404).json({ error: 'La pasarela configurada tokeniza en el navegador.' });
    res.json(p.tokenizar(req.body || {}));
  } catch (e) { next(e); }
});

router.post('/socia', limiteFallos, responder((req) => web.consultarSocia(req.body || {})));
// Verificación de correo (código de 6 dígitos) antes de inscribirse o comprar
const verificacion = require('../services/verificacionCorreoService');
router.post('/correo/codigo', limiteFallos, responder((req) => verificacion.solicitar((req.body || {}).correo, req.ip)));
router.post('/correo/verificar', limiteFallos, responder((req) => verificacion.verificar((req.body || {}).correo, (req.body || {}).codigo)));
router.post('/inscripcion', limiteFallos, limiteCobros, responder((req) => web.inscribir(req.body || {}, req.ip)));
router.post('/renovacion', limiteFallos, limiteCobros, responder((req) => web.renovar(req.body || {})));
router.post('/pedido', limiteFallos, limiteCobros, responder((req) => web.comprar(req.body || {})));

module.exports = router;
