// Carrusel del inicio de la web: llama al servicio y registra en la bitácora
const carrusel = require('../services/carruselService');
const bitacoraService = require('../services/bitacoraService');

const registro = (req, accion, texto, id) => bitacoraService.desdeReq(req, accion, texto, { modulo: 'carrusel', entidad: 'carrusel_inicio', entidad_id: id ? Number(id) : null });
const manejar = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

module.exports = {
  listar: manejar(async (req, res) => res.json(await carrusel.listar())),
  crear: manejar(async (req, res) => {
    const d = await carrusel.guardar(null, req.body || {});
    await registro(req, 'CREACION', `Creó la diapositiva "${d.titulo}" del carrusel`, d.id);
    res.status(201).json({ id: d.id });
  }),
  editar: manejar(async (req, res) => {
    const d = await carrusel.guardar(req.params.id, req.body || {});
    await registro(req, 'MODIFICACION', `Editó la diapositiva "${d.titulo}" del carrusel`, d.id);
    res.json({ id: d.id });
  }),
  eliminar: manejar(async (req, res) => {
    const d = await carrusel.eliminar(req.params.id);
    await registro(req, 'ELIMINACION', `Eliminó la diapositiva "${d.titulo}" del carrusel`, req.params.id);
    res.json({ success: true });
  }),
  ofertasAutomaticas: manejar(async (req, res) => {
    const r = carrusel.elegirOfertasAutomaticas((req.body || {}).activo === true);
    await registro(req, 'MODIFICACION', `Ofertas automáticas en el carrusel: ${r.ofertas_automaticas ? 'activadas' : 'desactivadas'}`);
    res.json(r);
  })
};
