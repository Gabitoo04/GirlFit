// Portal del repartidor (/repartidor en su celular): entra con su celular y su PIN, cambia el PIN la primera vez,
// ve SOLO sus pedidos (En espera / Listo / En camino / Entregados hoy) y su historial de entregas, marca "Lo recogí" y "Entregado".
// Su ubicación en vivo va por WebSocket (sockets/delivery.js), no por aquí.
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const repartidores = require('../../services/repartidorService');
const { manejar, json } = require('../../utils/controlador');
const { limitarIntentos } = require('../../middlewares/limitarIntentos');
const { AppError } = require('../../utils/errores');

const limiteIngreso = limitarIntentos({ nombre: 'portal-repartidor', maxFallos: 20, ventanaMs: 15 * 60 * 1000, mensaje: 'Demasiados intentos desde tu conexión.' });

// Sesión nueva al ingresar (no se reutiliza un id previo), salvo que en este navegador haya otra sesión abierta
// (personal o Mi cuenta): esa se conserva y solo se agrega la del repartidor
function abrirSesion(req, datos) {
  const poner = () => Object.assign(req.session, datos);
  if (req.session.userId || (req.session.cuentas && req.session.cuentas.length)) { poner(); return Promise.resolve(); }
  return new Promise((ok, mal) => req.session.regenerate((e) => { if (e) return mal(e); poner(); ok(); }));
}

// Todas las demás: con su sesión vigente (si le reiniciaron el PIN o lo desactivaron, debe volver a entrar)
const conSesion = (fn) => manejar(async (req, res) => {
  const r = await repartidores.deSesion(req.session);
  if (!r) {
    delete req.session.repartidorId; delete req.session.repartidorSello;
    return res.status(401).json({ error: 'Ingresa con tu celular y tu PIN.' });
  }
  // Hasta que cambie su PIN temporal solo puede ver su perfil y cambiarlo
  if (!r.pin_cambiado && !fn.permiteSinCambiar) return res.status(403).json({ error: 'Primero cambia tu PIN.', debe_cambiar_pin: true });
  res.json(await fn(req, r, req.body || {}));
});
const permitirSinCambiarPin = (fn) => Object.assign(fn, { permiteSinCambiar: true });

router.post('/ingresar', limiteIngreso, manejar(async (req, res) => {
  const { celular, pin } = req.body || {};
  const r = await repartidores.ingresar(celular, pin);
  await abrirSesion(req, { repartidorId: r.id, repartidorSello: r.sello });
  res.json({ success: true, debe_cambiar_pin: r.debeCambiarPin });
}));
router.post('/salir', json(async (req) => {
  delete req.session.repartidorId; delete req.session.repartidorSello;
  return { success: true };
}));
router.get('/yo', conSesion(permitirSinCambiarPin(async (req, r) => repartidores.perfil(r))));
router.post('/pin', conSesion(permitirSinCambiarPin(async (req, r, body) => {
  const { sello } = await repartidores.cambiarPin(r, body.actual, body.nuevo);
  req.session.repartidorSello = sello; // la sesión sigue abierta con el PIN nuevo
  return { success: true };
})));
router.get('/foto', manejar(async (req, res) => {
  const r = await repartidores.deSesion(req.session);
  if (!r) return res.status(401).json({ error: 'Ingresa con tu celular y tu PIN.' });
  if (!r.foto) return res.status(404).end();
  const foto = r.foto;
  res.set('Cache-Control', 'private, max-age=3600').type('jpeg').send(foto);
}));
router.get('/pedidos', conSesion(async (req, r) => repartidores.pedidosDe(r.id)));
router.get('/historial', conSesion(async (req, r) => repartidores.historialDe(r.id, { periodo: String(req.query.periodo || 'semana'), pagina: req.query.pagina })));
// Lo que hace el repartidor queda en el pedido (enviado_en, entregado_en y repartidor_id)
router.post('/pedidos/:id/recoger', conSesion(async (req, r) => repartidores.recoger(r, req.params.id)));
// Foto de la entrega (obligatoria antes de "Entregado"): llega la imagen tal cual del celular
router.post('/pedidos/:id/foto', express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/octet-stream'], limit: '12mb' }),
  conSesion(async (req, r) => repartidores.fotoEntrega(r, req.params.id, req.body)));
// Lo que cobró hoy y lo que aún debe rendir en recepción
router.get('/rendicion', conSesion(async (req, r) => require('../../services/rendicionService').resumenRepartidor(r.id)));
router.post('/pedidos/:id/entregar', conSesion(async (req, r, body) => {
  if (body.metodo_pago !== undefined && typeof body.metodo_pago !== 'string') throw new AppError('Método de pago inválido.');
  return repartidores.entregar(r, req.params.id, { metodo_pago: body.metodo_pago, operacion: typeof body.operacion === 'string' ? body.operacion : undefined, partes: Array.isArray(body.partes) ? body.partes : undefined });
}));

module.exports = router;
