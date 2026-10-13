// Libro de Reclamaciones: la web registra hojas; el personal las lista y responde (queda en la bitácora)
const reclamaciones = require('../services/reclamacionService');
const bitacoraService = require('../services/bitacoraService');

const manejar = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

module.exports = {
  registrar: manejar(async (req, res) => res.status(201).json(await reclamaciones.registrar(req.body || {}, req.ip))),
  listar: manejar(async (req, res) => res.json(await reclamaciones.listar())),
  responder: manejar(async (req, res) => {
    const h = await reclamaciones.responder(req.params.id, (req.body || {}).respuesta, req.session.userId);
    await bitacoraService.desdeReq(req, 'MODIFICACION', `Respondió la hoja de reclamación ${h.codigo}`, { modulo: 'reclamaciones', entidad: 'libro_reclamaciones', entidad_id: Number(h.id) });
    res.json({ success: true });
  })
};
