const { Membresia } = require('../models');
const bitacoraService = require('../services/bitacoraService');
const { diferencias } = require('../services/bitacoraService');
const { AppError, soloCampos } = require('../utils/errores');
const { conPrecioVigente, validarOferta } = require('../utils/constantes');

// Catálogo de planes (tabla "membresias")
const CAMPOS = ['nombre', 'precio', 'precio_oferta', 'oferta_hasta', 'duracion_dias', 'beneficios', 'estado'];

function validar(datos, esNuevo, precioActual) {
  validarOferta(datos, precioActual, AppError);
  if (esNuevo && (!datos.nombre || !String(datos.nombre).trim())) throw new AppError('El nombre del plan es obligatorio.');
  if (datos.precio !== undefined || esNuevo) {
    const p = Number(datos.precio);
    if (!isFinite(p) || p <= 0) throw new AppError('El precio del plan debe ser mayor a 0.');
  }
  if (datos.duracion_dias !== undefined || esNuevo) {
    const d = Number(datos.duracion_dias);
    if (!Number.isInteger(d) || d <= 0) throw new AppError('La duración debe ser un número entero de días mayor a 0.');
  }
  if (datos.estado !== undefined && !['Activo', 'Inactivo'].includes(datos.estado)) throw new AppError('Estado inválido.');
}

class CatalogoController {
  async getAll(req, res, next) {
    try {
      const planes = await Membresia.findAll({ where: { estado: ['Activo', 'Inactivo'] } });
      res.json(planes.map(p => conPrecioVigente(p.toJSON())));
    } catch (error) {
      next(error);
    }
  }

  async create(req, res, next) {
    try {
      const datos = soloCampos(req.body, CAMPOS);
      validar(datos, true);
      const plan = await Membresia.create(datos);
      await bitacoraService.desdeReq(req, 'CREACION', `Creó el plan "${plan.nombre}" (S/ ${plan.precio}, ${plan.duracion_dias} días)`,
        { modulo: 'membresias', entidad: 'membresias', entidad_id: plan.id });
      res.status(201).json(plan);
    } catch (error) {
      next(error);
    }
  }

  async update(req, res, next) {
    try {
      const plan = await Membresia.findByPk(req.params.id);
      if (!plan) return res.status(404).json({ error: 'No encontrado' });
      const antes = plan.toJSON();
      const datos = soloCampos(req.body, CAMPOS);
      validar(datos, false, plan.precio);
      await plan.update(datos);
      const cambios = diferencias(antes, plan.toJSON(), CAMPOS);
      if (Object.keys(cambios).length) {
        await bitacoraService.desdeReq(req, 'MODIFICACION', `Editó el plan "${plan.nombre}"`,
          { modulo: 'membresias', entidad: 'membresias', entidad_id: plan.id, detalle: cambios });
      }
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }

  async delete(req, res, next) {
    try {
      const plan = await Membresia.findByPk(req.params.id);
      if (!plan) return res.status(404).json({ error: 'No encontrado' });
      await plan.update({ estado: 'Eliminado' });
      await bitacoraService.desdeReq(req, 'ELIMINACION', `Eliminó el plan "${plan.nombre}"`,
        { modulo: 'membresias', entidad: 'membresias', entidad_id: plan.id });
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new CatalogoController();
