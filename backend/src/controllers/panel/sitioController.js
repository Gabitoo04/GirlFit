// Sedes y Entrenadoras: llama al servicio y registra en la bitácora
const sitio = require('../../services/sitioService');
const bitacoraService = require('../../services/bitacoraService');

const registro = (req, accion, texto, entidad, id) => bitacoraService.desdeReq(req, accion, texto, { modulo: entidad, entidad, entidad_id: Number(id) });
const { manejar } = require('../../utils/controlador');

module.exports = {
  // ---------- Sedes ----------
  listarSedes: manejar(async (req, res) => res.json(await sitio.listarSedes())),
  crearSede: manejar(async (req, res) => {
    const s = await sitio.guardarSede(null, req.body || {});
    await registro(req, 'CREACION', `Creó la sede "${s.nombre}"`, 'sedes', s.id);
    res.status(201).json(s);
  }),
  editarSede: manejar(async (req, res) => {
    const s = await sitio.guardarSede(req.params.id, req.body || {});
    await registro(req, 'MODIFICACION', `Editó la sede "${s.nombre}"`, 'sedes', s.id);
    res.json(s);
  }),
  eliminarSede: manejar(async (req, res) => {
    const s = await sitio.eliminarSede(req.params.id);
    await registro(req, 'ELIMINACION', `Eliminó la sede "${s.nombre}"`, 'sedes', req.params.id);
    res.json({ success: true });
  }),

  // ---------- Entrenadoras ----------
  listarEntrenadoras: manejar(async (req, res) => res.json(await sitio.listarEntrenadoras())),
  cuentasEntrenadoras: manejar(async (req, res) => res.json(await sitio.cuentasParaEntrenadoras())),
  crearEntrenadora: manejar(async (req, res) => {
    const e = await sitio.guardarEntrenadora(null, req.body || {});
    await registro(req, 'CREACION', `Registró a la entrenadora ${e.nombre}`, 'entrenadoras', e.id);
    res.status(201).json({ id: e.id });
  }),
  editarEntrenadora: manejar(async (req, res) => {
    const e = await sitio.guardarEntrenadora(req.params.id, req.body || {});
    await registro(req, 'MODIFICACION', `Editó a la entrenadora ${e.nombre}`, 'entrenadoras', e.id);
    res.json({ id: e.id });
  }),
  eliminarEntrenadora: manejar(async (req, res) => {
    const e = await sitio.eliminarEntrenadora(req.params.id);
    await registro(req, 'ELIMINACION', `Eliminó a la entrenadora ${e.nombre}`, 'entrenadoras', req.params.id);
    res.json({ success: true });
  }),

  // ---------- Espacios ----------
  listarEspacios: manejar(async (req, res) => res.json(await sitio.listarEspacios())),
  crearEspacio: manejar(async (req, res) => {
    const e = await sitio.guardarEspacio(null, req.body || {});
    await registro(req, 'CREACION', `Creó el espacio "${e.nombre}"`, 'espacios', e.id);
    res.status(201).json({ id: e.id });
  }),
  editarEspacio: manejar(async (req, res) => {
    const e = await sitio.guardarEspacio(req.params.id, req.body || {});
    await registro(req, 'MODIFICACION', `Editó el espacio "${e.nombre}"`, 'espacios', e.id);
    res.json({ id: e.id });
  }),
  eliminarEspacio: manejar(async (req, res) => {
    const e = await sitio.eliminarEspacio(req.params.id);
    await registro(req, 'ELIMINACION', `Eliminó el espacio "${e.nombre}"`, 'espacios', req.params.id);
    res.json({ success: true });
  })
};
