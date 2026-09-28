const { Membresia } = require('../models');

class CatalogoController {
  async getAll(req, res) {
    try {
      const planes = await Membresia.findAll({ where: { estado: ['Activo', 'Inactivo'] } });
      res.json(planes);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async create(req, res) {
    try {
      const plan = await Membresia.create(req.body);
      res.status(201).json(plan);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async update(req, res) {
    try {
      const plan = await Membresia.findByPk(req.params.id);
      if (plan) {
        await plan.update(req.body);
        res.json({ success: true });
      } else {
        res.status(404).json({ error: 'No encontrado' });
      }
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async delete(req, res) {
    try {
      const plan = await Membresia.findByPk(req.params.id);
      if (plan) {
        await plan.update({ estado: 'Eliminado' });
        res.json({ success: true });
      } else {
        res.status(404).json({ error: 'No encontrado' });
      }
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
}

module.exports = new CatalogoController();
