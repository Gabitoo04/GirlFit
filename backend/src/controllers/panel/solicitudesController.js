// Solicitudes para entrenar: listar (la entrenadora ve solo las suyas) y aceptar o rechazar
const servicio = require('../../services/solicitudesEntrenadoraService');
const bitacoraService = require('../../services/bitacoraService');
const { manejar } = require('../../utils/controlador');

const quien = (req) => ({ usuarioId: req.session.userId, perfil: req.session.userPerfil });

module.exports = {
  listar: manejar(async (req, res) => res.json(await servicio.listar({ ...quien(req), estado: req.query.estado }))),
  responder: manejar(async (req, res) => {
    const r = await servicio.responder(req.params.id, req.body || {}, quien(req));
    await bitacoraService.desdeReq(req, 'MODIFICACION', `${r.estado === 'Aceptada' ? 'Aceptó' : 'Rechazó'} la solicitud de ${r.cliente} para entrenar con ${r.entrenadora}`,
      { modulo: 'solicitudes', entidad: 'solicitudes_entrenadora', entidad_id: r.id });
    res.json(r);
  })
};
