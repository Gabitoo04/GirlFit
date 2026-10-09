// Sedes y Entrenadoras (permisos: opciones "sedes" y "entrenadoras" en Perfiles)
const express = require('express');
const sitio = require('../services/sitioService');
const bitacoraService = require('../services/bitacoraService');
const { requireOpcion } = require('../middlewares/authMiddleware');

const router = express.Router();
const ok = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
const registro = (req, accion, texto, entidad, id) => bitacoraService.desdeReq(req, accion, texto, { modulo: entidad, entidad, entidad_id: id });

// ---------- Sedes ----------
router.get('/sedes', requireOpcion('sedes', 'entrenadoras'), ok(async (req, res) => res.json(await sitio.listarSedes())));
router.post('/sedes', requireOpcion('sedes'), ok(async (req, res) => {
  const s = await sitio.guardarSede(null, req.body || {});
  await registro(req, 'CREACION', `Creó la sede "${s.nombre}"`, 'sedes', s.id);
  res.status(201).json(s);
}));
router.put('/sedes/:id', requireOpcion('sedes'), ok(async (req, res) => {
  const s = await sitio.guardarSede(req.params.id, req.body || {});
  await registro(req, 'MODIFICACION', `Editó la sede "${s.nombre}"`, 'sedes', s.id);
  res.json(s);
}));
router.delete('/sedes/:id', requireOpcion('sedes'), ok(async (req, res) => {
  const s = await sitio.eliminarSede(req.params.id);
  await registro(req, 'ELIMINACION', `Eliminó la sede "${s.nombre}"`, 'sedes', Number(req.params.id));
  res.json({ success: true });
}));

// ---------- Entrenadoras ----------
router.get('/entrenadoras', requireOpcion('entrenadoras'), ok(async (req, res) => res.json(await sitio.listarEntrenadoras())));
router.post('/entrenadoras', requireOpcion('entrenadoras'), ok(async (req, res) => {
  const e = await sitio.guardarEntrenadora(null, req.body || {});
  await registro(req, 'CREACION', `Registró a la entrenadora ${e.nombre}`, 'entrenadoras', e.id);
  res.status(201).json({ id: e.id });
}));
router.put('/entrenadoras/:id', requireOpcion('entrenadoras'), ok(async (req, res) => {
  const e = await sitio.guardarEntrenadora(req.params.id, req.body || {});
  await registro(req, 'MODIFICACION', `Editó a la entrenadora ${e.nombre}`, 'entrenadoras', e.id);
  res.json({ id: e.id });
}));
router.delete('/entrenadoras/:id', requireOpcion('entrenadoras'), ok(async (req, res) => {
  const e = await sitio.eliminarEntrenadora(req.params.id);
  await registro(req, 'ELIMINACION', `Eliminó a la entrenadora ${e.nombre}`, 'entrenadoras', Number(req.params.id));
  res.json({ success: true });
}));

module.exports = router;
