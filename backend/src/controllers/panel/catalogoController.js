// Catálogo de planes (tabla "membresias"): la lógica está en services/catalogoService.js
const catalogoService = require('../../services/catalogoService');
const bitacoraService = require('../../services/bitacoraService');

const registro = (req, accion, texto, plan, detalle) =>
  bitacoraService.desdeReq(req, accion, texto, { modulo: 'membresias', entidad: 'membresias', entidad_id: plan.id, ...(detalle ? { detalle } : {}) });

class CatalogoController {
  async getAll(req, res, next) {
    try {
      res.json(await catalogoService.listar());
    } catch (error) {
      next(error);
    }
  }

  async create(req, res, next) {
    try {
      const plan = await catalogoService.crear(req.body);
      await registro(req, 'CREACION', `Creó la membresía "${plan.nombre}" (S/ ${plan.precio}, ${plan.duracion_dias} días)`, plan);
      res.status(201).json(plan);
    } catch (error) {
      next(error);
    }
  }

  async update(req, res, next) {
    try {
      const { plan, cambios } = await catalogoService.actualizar(req.params.id, req.body);
      if (Object.keys(cambios).length) await registro(req, 'MODIFICACION', `Editó la membresía "${plan.nombre}"`, plan, cambios);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }

  async delete(req, res, next) {
    try {
      const plan = await catalogoService.eliminar(req.params.id);
      await registro(req, 'ELIMINACION', `Eliminó la membresía "${plan.nombre}"`, plan);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new CatalogoController();
