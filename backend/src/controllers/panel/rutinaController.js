const bitacoraService = require('../../services/bitacoraService');
const { diferencias } = require('../../services/bitacoraService');
const RutinaService = require('../../services/rutinaService');

const CAMPOS_AUDITADOS = ['nombre', 'dias_semana', 'grupos_musculares', 'estado'];
const auditoria = (id) => ({ modulo: 'rutinas', entidad: 'rutinas', entidad_id: id });

class RutinaController {
  async getAll(req, res, next) {
    try {
      res.json(await RutinaService.getAll());
    } catch (error) {
      next(error);
    }
  }
  async getById(req, res, next) {
    try {
      const record = await RutinaService.getById(req.params.id);
      if (record) res.json(record);
      else res.status(404).json({ error: 'Rutina no encontrada' });
    } catch (error) {
      next(error);
    }
  }
  async create(req, res, next) {
    try {
      const record = await RutinaService.create(req.body);
      await bitacoraService.desdeReq(req, 'CREACION', record.recuperada ? `Recuperó la rutina eliminada "${record.nombre}" (se creó con el mismo nombre)` : `Creó la rutina "${record.nombre}"`, auditoria(record.id));
      res.status(201).json({ ...record.toJSON(), recuperada: !!record.recuperada });
    } catch (error) {
      next(error);
    }
  }
  async update(req, res, next) {
    try {
      const antes = await RutinaService.getById(req.params.id);
      if (!antes) return res.status(404).json({ error: 'Rutina no encontrada' });
      const datosAntes = antes.toJSON();
      const record = await RutinaService.update(req.params.id, req.body);
      const cambios = diferencias(datosAntes, record.toJSON(), CAMPOS_AUDITADOS);
      if (Object.keys(cambios).length) {
        await bitacoraService.desdeReq(req, 'MODIFICACION', `Editó la rutina "${record.nombre}"`, { ...auditoria(record.id), detalle: cambios });
      }
      res.json(record);
    } catch (error) {
      next(error);
    }
  }
  // ---------- Rutinas asignadas a clientas ----------
  async asignaciones(req, res, next) {
    try { res.json(await RutinaService.asignaciones(req.query)); } catch (error) { next(error); }
  }
  async buscarClientas(req, res, next) {
    try { res.json(await RutinaService.buscarClientas(req.query.q)); } catch (error) { next(error); }
  }
  async asignar(req, res, next) {
    try {
      const a = await RutinaService.asignar(req.body || {}, req.session.userId);
      await bitacoraService.desdeReq(req, 'CREACION', `Asignó la rutina "${a.rutina}" a ${a.cliente}`, { modulo: 'rutinas', entidad: 'cliente_rutinas', entidad_id: a.id });
      res.status(201).json(a);
    } catch (error) { next(error); }
  }
  async finalizar(req, res, next) {
    try {
      const a = await RutinaService.finalizar(req.params.id);
      await bitacoraService.desdeReq(req, 'MODIFICACION', `Finalizó la rutina "${a.rutina}" de ${a.cliente}`, { modulo: 'rutinas', entidad: 'cliente_rutinas', entidad_id: a.id });
      res.json({ success: true });
    } catch (error) { next(error); }
  }
  async delete(req, res, next) {
    try {
      const record = await RutinaService.getById(req.params.id);
      if (!record) return res.status(404).json({ error: 'Rutina no encontrada' });
      await RutinaService.delete(req.params.id);
      await bitacoraService.desdeReq(req, 'ELIMINACION', `Eliminó la rutina "${record.nombre}"`, auditoria(record.id));
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new RutinaController();
