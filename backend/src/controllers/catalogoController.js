const { Membresia } = require('../models');

class CatalogoController {
  async getAll(req, res, next) {
    try {
      const planes = await Membresia.findAll({ where: { estado: ['Activo', 'Inactivo'] } });
      res.json(planes);
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }

  async create(req, res, next) {
    try {
      const plan = await Membresia.create(req.body);
      res.status(201).json(plan);
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }

  async update(req, res, next) {
    try {
      const plan = await Membresia.findByPk(req.params.id);
      if (plan) {
        await plan.update(req.body);
        res.json({ success: true });
      } else {
        res.status(404).json({ error: 'No encontrado' });
      }
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }

  async delete(req, res, next) {
    try {
      const plan = await Membresia.findByPk(req.params.id);
      if (plan) {
        await plan.update({ estado: 'Eliminado' });
        res.json({ success: true });
      } else {
        res.status(404).json({ error: 'No encontrado' });
      }
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
}

module.exports = new CatalogoController();
