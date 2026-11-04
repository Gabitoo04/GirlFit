// Equipos autorizados para el panel (solo el Administrador): listar, autorizar uno nuevo y revocar
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const equipos = require('../../services/equiposService');
const bitacora = require('../../services/bitacoraService');
const { json } = require('../../utils/controlador');

// Autorizar equipos es de seguridad: solo el Administrador (aunque otro perfil tenga Configuración)
router.use((req, res, next) => (req.session.userPerfil === 'Admin' ? next() : res.status(403).json({ error: 'Solo el administrador gestiona los equipos autorizados.' })));

const registro = (req, accion, texto, id) => bitacora.desdeReq(req, accion, texto, { modulo: 'configuracion', entidad: 'equipos_autorizados', entidad_id: id });

router.get('/', json(async (req) => ({
  equipos: await equipos.listar(),
  este: equipos.esLocal(req) ? { local: true } : await equipos.equipoDe(req)
})));
router.post('/', json(async (req, body) => {
  const c = await equipos.generarCodigo(body.nombre, req.session.userId);
  await registro(req, 'CREACION', `Generó un código para autorizar el equipo "${c.nombre}"`, c.id);
  return c;
}));
router.delete('/:id', json(async (req) => {
  const e = await equipos.revocar(Number(req.params.id) || 0);
  await registro(req, 'ELIMINACION', `Revocó la autorización del equipo "${e.nombre}"`, e.id);
  return { ok: true };
}));

router.delete('/:id/eliminar', json(async (req) => {
  const e = await equipos.eliminar(Number(req.params.id) || 0);
  await registro(req, 'ELIMINACION', `Eliminó de la lista el equipo "${e.nombre}"`, e.id);
  return { ok: true };
}));

module.exports = router;
