// Mi perfil (cualquier trabajador con sesión): foto, datos de contacto, contraseña, horas trabajadas y su turno
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const perfil = require('../../services/miPerfilService');
const bitacora = require('../../services/bitacoraService');
const { json, manejar } = require('../../utils/controlador');

router.use((req, res, next) => (req.session && req.session.userId ? next() : res.status(401).json({ error: 'No autorizado. Inicia sesión.' })));

const registro = (req, texto) => bitacora.desdeReq(req, 'MODIFICACION', texto, { modulo: 'usuarios', entidad: 'usuarios', entidad_id: req.session.userId });

router.get('/', json((req) => perfil.datos(req.session.userId)));
router.put('/foto', json(async (req, body) => {
  const r = await perfil.guardarFoto(req.session.userId, body.imagen);
  await registro(req, 'Cambió su foto de perfil');
  return r;
}));
router.delete('/foto', json(async (req) => {
  const r = await perfil.quitarFoto(req.session.userId);
  await registro(req, 'Quitó su foto de perfil');
  return r;
}));
router.put('/contacto', json(async (req, body) => {
  const r = await perfil.contacto(req.session.userId, body);
  await registro(req, 'Cambió sus datos de contacto');
  return r;
}));
router.put('/clave', json(async (req, body) => {
  const { sello, ...r } = await perfil.cambiarClave(req.session.userId, body);
  req.session.sello = sello; // esta sesión sigue abierta; las demás de la misma cuenta se cierran
  await registro(req, 'Cambió su contraseña');
  return r;
}));
router.get('/horas', json((req) => perfil.horas(req.session.userId)));
// Mi turno: la entrada y la salida las marca el propio trabajador
const personal = require('../../services/asistenciaPersonalService');
router.get('/turno', json((req) => personal.miTurno(req.session.userId)));
router.post('/turno/iniciar', json(async (req) => {
  const t = await personal.iniciarTurno(req.session.userId);
  await bitacora.desdeReq(req, 'CREACION', `Inició su turno a las ${t.hora}`, { modulo: 'usuarios', entidad: 'asistencias_personal', entidad_id: t.id });
  return t;
}));
router.post('/turno/terminar', json(async (req) => {
  const t = await personal.terminarTurno(req.session.userId);
  await bitacora.desdeReq(req, 'MODIFICACION', `Terminó su turno (${t.desde} - ${t.hasta})`, { modulo: 'usuarios', entidad: 'asistencias_personal', entidad_id: t.id });
  return t;
}));

// Foto de perfil de un trabajador (el avatar del panel y la lista de asistencia del personal)
router.get('/foto/:id', manejar(async (req, res) => {
  const jpeg = await perfil.foto(Number(req.params.id) || 0);
  if (!jpeg) return res.status(404).json({ error: 'Sin foto' });
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000' }).send(jpeg); // la URL lleva ?v=versión
}));

module.exports = router;
