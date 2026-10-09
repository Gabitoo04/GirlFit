const MembresiaService = require("../services/MembresiaService");
const renovacionService = require("../services/renovacionService");
const bitacoraService = require("../services/bitacoraService");
const { diferencias } = require("../services/bitacoraService");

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
      const m = await MembresiaService.create(req.body);
      await bitacoraService.desdeReq(req, 'CREACION',
        `Registró manualmente la membresía "${m.tipo}" de la clienta #${m.cliente_id} (${m.fecha_inicio} → ${m.fecha_vencimiento}) sin cobro asociado`,
        { modulo: 'membresias', entidad: 'clientes_membresias', entidad_id: m.id, detalle: { precio: m.precio, estado: m.estado } });
      res.status(201).json(m);
    } catch (error) {
      next(error);
    }
  }
  async update(req, res, next) {
    try {
      const r = await MembresiaService.update(req.params.id, req.body);
      if (!r) return res.status(404).json({ error: "Membresía no encontrada" });
      const cambios = diferencias(r.antes, r.membresia.toJSON(), ['tipo', 'precio', 'fecha_inicio', 'fecha_vencimiento', 'estado', 'observaciones']);
      if (Object.keys(cambios).length) {
        await bitacoraService.desdeReq(req, 'MODIFICACION', `Editó la membresía #${r.membresia.id} de la clienta #${r.membresia.cliente_id}`,
          { modulo: 'membresias', entidad: 'clientes_membresias', entidad_id: r.membresia.id, detalle: cambios });
      }
      res.json(r.membresia);
    } catch (error) {
      next(error);
    }
  }
  async delete(req, res, next) {
    try {
      const m = await MembresiaService.delete(req.params.id);
      if (!m) return res.status(404).json({ error: "Membresía no encontrada" });
      await bitacoraService.desdeReq(req, 'ELIMINACION', `Canceló la membresía "${m.tipo}" #${m.id} de la clienta #${m.cliente_id}`,
        { modulo: 'membresias', entidad: 'clientes_membresias', entidad_id: m.id });
      res.json({ success: true });
    } catch (error) {
      next(error);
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
      await bitacoraService.desdeReq(req, 'CREACION',
        `Renovó "${r.plan.nombre}" de ${r.cliente.nombre} (${r.inicio} → ${r.vencimiento}), S/ ${r.plan.precio} en ${r.pago.metodo_pago}, ${r.pago.comprobante}`,
        { modulo: 'membresias', entidad: 'pagos', entidad_id: r.pago.id, detalle: { membresia_id: r.membresia.id, inicio: r.inicio, vencimiento: r.vencimiento } });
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
