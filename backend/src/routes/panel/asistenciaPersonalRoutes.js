// Asistencia del personal (permiso: opción "usuarios"): entradas, salidas y horas por trabajador
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const personal = require('../../services/asistenciaPersonalService');
const { json } = require('../../utils/controlador');

router.get('/', json((req) => personal.listar(req.query)));
router.get('/en-turno', json(() => personal.enTurno()));
// Correcciones del administrador (quedan en la bitácora)
const bitacora = require('../../services/bitacoraService');
const registro = (req, accion, texto, id) => bitacora.desdeReq(req, accion, texto, { modulo: 'usuarios', entidad: 'asistencias_personal', entidad_id: id });
const rango = (a) => `${a.entrada}${a.salida ? ' - ' + a.salida : ' (sin salida)'}`;
router.post('/', json(async (req, body) => {
  const a = await personal.crear(body);
  await registro(req, 'CREACION', `Agregó la asistencia de ${a.nombre} del ${a.fecha}: ${rango(a)}`, a.id);
  return a;
}));
router.put('/:id', json(async (req, body) => {
  const a = await personal.corregir(Number(req.params.id) || 0, body);
  await registro(req, 'MODIFICACION', `Corrigió la asistencia de ${a.nombre} del ${a.fecha}: ${rango(a)}`, a.id);
  return a;
}));
router.delete('/:id', json(async (req) => {
  const a = await personal.eliminar(Number(req.params.id) || 0, req.session.userId);
  await registro(req, 'ELIMINACION', `Eliminó la asistencia de ${a.nombre} del ${a.cuando}`, a.id);
  return { ok: true };
}));

module.exports = router;
