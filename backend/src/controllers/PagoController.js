const bitacoraService = require('../services/bitacoraService');
const PagoService = require("../services/PagoService");

class PagoController {
  async getAll(req, res) {
    try {
      const records = await PagoService.getAll();
      res.json(records);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
  async getById(req, res) {
    try {
      const record = await PagoService.getById(req.params.id);
      if (record) res.json(record);
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
  async create(req, res) {
    try {
      const record = await PagoService.create(req.body);
      res.status(201).json(record);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
  async update(req, res) {
    try {
      const record = await PagoService.update(req.params.id, req.body);
      if (record) res.json(record);
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
  async delete(req, res) {
    try {
      const success = await PagoService.delete(req.params.id);
      if (success) res.json({ message: "Deleted" });
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

}

module.exports = new PagoController();
