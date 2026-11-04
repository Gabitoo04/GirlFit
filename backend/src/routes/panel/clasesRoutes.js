// Clases grupales (permiso: opción "clases"): horario semanal, clases de un solo día y reservas de cada sesión
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const clases = require('../../services/clasesService');
const bitacora = require('../../services/bitacoraService');
const { json } = require('../../utils/controlador');

const registro = (req, accion, texto, id) => bitacora.desdeReq(req, accion, texto, { modulo: 'clases', entidad: 'clases', entidad_id: id });

router.get('/', json(() => clases.listar()));
router.get('/sesiones', json((req) => clases.sesiones({ dias: 7, desde: req.query.desde }))); // una semana desde ?desde=
router.get('/:id/reservas', json((req) => clases.reservasDeSesion(req.params.id, req.query.fecha)));
router.post('/', json(async (req, body) => {
  const c = await clases.crear(body);
  await registro(req, 'CREACION', `Creó la clase ${c.nombre} (${c.fecha ? clases.fechaTexto(c.fecha) : 'cada ' + clases.DIAS[c.dia_semana].toLowerCase()} ${c.hora_inicio.slice(0, 5)}, ${c.cupos} cupos)`, c.id);
  return c;
}));
router.put('/:id', json(async (req, body) => {
  const c = await clases.actualizar(req.params.id, body);
  await registro(req, 'MODIFICACION', `Editó la clase ${c.nombre}`, c.id);
  return c;
}));
router.delete('/:id', json(async (req) => {
  const r = await clases.eliminar(req.params.id);
  await registro(req, 'ELIMINACION', `Eliminó la clase ${r.clase}${r.reservas_canceladas ? ` (se cancelaron ${r.reservas_canceladas} reservas y se avisó a las clientas)` : ''}`, Number(req.params.id));
  return r;
}));

module.exports = router;
