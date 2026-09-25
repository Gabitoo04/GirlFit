const MembresiaService = require("../services/MembresiaService");

class MembresiaController {
  async getAll(req, res) {
    try {
      const records = await MembresiaService.getAll();
      res.json(records);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
  async getById(req, res) {
    try {
      const record = await MembresiaService.getById(req.params.id);
      if (record) res.json(record);
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
  async create(req, res) {
    try {
      const record = await MembresiaService.create(req.body);
      res.status(201).json(record);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
  async update(req, res) {
    try {
      const record = await MembresiaService.update(req.params.id, req.body);
      if (record) res.json(record);
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
  async delete(req, res) {
    try {
      const success = await MembresiaService.delete(req.params.id);
      if (success) res.json({ message: "Deleted" });
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async getCatalogo(req, res) {
    try {
      const records = await MembresiaService.getCatalogo();
      res.json(records);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

}

module.exports = new MembresiaController();
