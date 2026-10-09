const bitacoraService = require('../services/bitacoraService');
const PagoService = require("../services/PagoService");

class PagoController {
  async getAll(req, res, next) {
    try {
      const records = await PagoService.getAll();
      res.json(records);
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async getById(req, res, next) {
    try {
      const record = await PagoService.getById(req.params.id);
      if (record) res.json(record);
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async create(req, res, next) {
    try {
      const record = await PagoService.create(req.body);
      res.status(201).json(record);
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async update(req, res, next) {
    try {
      const record = await PagoService.update(req.params.id, req.body);
      if (record) res.json(record);
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async delete(req, res, next) {
    try {
      const success = await PagoService.delete(req.params.id);
      if (success) res.json({ message: "Deleted" });
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }

}

module.exports = new PagoController();
