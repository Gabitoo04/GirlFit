// Centro de notificaciones (cualquier trabajador con sesión; cada uno ve los avisos de sus módulos)
const express = require('express');
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const notif = require('../../services/notificacionesService');
const { json } = require('../../utils/controlador');

router.use((req, res, next) => (req.session && req.session.userId ? next() : res.status(401).json({ error: 'No autorizado. Inicia sesión.' })));

router.get('/', json((req) => notif.listar(req.session.userId, req.session.userPerfil)));
router.post('/leidas', json(async (req) => { await notif.marcarTodas(req.session.userId, req.session.userPerfil); return notif.listar(req.session.userId, req.session.userPerfil); }));
router.post('/modulo/leidas', json(async (req, body) => { await notif.marcarModulo(req.session.userId, req.session.userPerfil, (body || req.body || {}).modulo); return notif.listar(req.session.userId, req.session.userPerfil); }));
router.post('/:id/leida', json(async (req) => { await notif.marcarLeida(req.session.userId, Number(req.params.id) || 0); return notif.listar(req.session.userId, req.session.userPerfil); }));

module.exports = router;
