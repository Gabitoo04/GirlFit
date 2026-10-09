const MembresiaService = require("../services/MembresiaService");
const renovacionService = require("../services/renovacionService");
const bitacoraService = require("../services/bitacoraService");

class MembresiaController {
  async getAll(req, res, next) {
    try {
      const records = await MembresiaService.getAll();
      res.json(records);
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async getById(req, res, next) {
    try {
      const record = await MembresiaService.getById(req.params.id);
      if (record) res.json(record);
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async create(req, res, next) {
    try {
      const record = await MembresiaService.create(req.body);
      res.status(201).json(record);
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async update(req, res, next) {
    try {
      const record = await MembresiaService.update(req.params.id, req.body);
      if (record) res.json(record);
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  async delete(req, res, next) {
    try {
      const success = await MembresiaService.delete(req.params.id);
      if (success) res.json({ message: "Deleted" });
      else res.status(404).json({ message: "Not found" });
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }

  // GET /api/membresias/renovar/previsualizar?cliente_id=&plan_id=
  async previsualizarRenovacion(req, res, next) {
    try {
      const { plan, inicio, vencimiento, membresiaActual } = await renovacionService.calcular(req.query.cliente_id, req.query.plan_id);
      res.json({ plan: { id: plan.id, nombre: plan.nombre, precio: plan.precio, duracion_dias: plan.duracion_dias }, inicio, vencimiento, membresiaActual });
    } catch (error) {
      next(error);
    }
  }

  // POST /api/membresias/renovar { cliente_id, plan_id, metodo_pago }
  async renovar(req, res, next) {
    try {
      const r = await renovacionService.renovar(req.body, req.session.userId);
      await bitacoraService.registrar(req.session.userId, 'CREACION',
        `Renovó "${r.plan.nombre}" de ${r.cliente.nombre} (${r.inicio} → ${r.vencimiento}), S/ ${r.plan.precio} en ${r.pago.metodo_pago}, ${r.pago.comprobante}`);
      res.status(201).json({
        success: true,
        membresia_id: r.membresia.id,
        pago_id: r.pago.id,
        comprobante: r.pago.comprobante,
        inicio: r.inicio,
        vencimiento: r.vencimiento
      });
    } catch (error) {
      next(error);
    }
  }

  async getCatalogo(req, res, next) {
    try {
      const records = await MembresiaService.getCatalogo();
      res.json(records);
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }

}

module.exports = new MembresiaController();
