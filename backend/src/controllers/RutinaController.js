const RutinaService = require("../services/RutinaService");

class RutinaController {
  async getAll(req, res, next) {
    try {
      const records = await RutinaService.getAll();
      res.json(records);
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async getById(req, res, next) {
    try {
      const record = await RutinaService.getById(req.params.id);
      if (record) res.json(record);
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async create(req, res, next) {
    try {
      const record = await RutinaService.create(req.body);
      res.status(201).json(record);
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async update(req, res, next) {
    try {
      const record = await RutinaService.update(req.params.id, req.body);
      if (record) res.json(record);
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async delete(req, res, next) {
    try {
      const success = await RutinaService.delete(req.params.id);
      if (success) res.json({ message: "Deleted" });
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }

}

module.exports = new RutinaController();
