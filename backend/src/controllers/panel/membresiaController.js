const MembresiaService = require("../../services/membresiaService");
const renovacionService = require("../../services/renovacionService");
const congelamientoService = require("../../services/congelamientoService");
const bitacoraService = require("../../services/bitacoraService");
const { diferencias } = require("../../services/bitacoraService");

class MembresiaController {
  async getAll(req, res, next) {
    try {
      const records = await MembresiaService.getAll(req.query);
      res.json(records);
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }
  // GET /api/membresias/historial/:clienteId
  async historial(req, res, next) {
    try { res.json(await MembresiaService.historial(req.params.clienteId)); } catch (error) { next(error); }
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
      const { plan, inicio, vencimiento, membresiaActual, precio } = await renovacionService.calcular(req.query.cliente_id, req.query.plan_id);
      res.json({ plan: { id: plan.id, nombre: plan.nombre, precio, precio_normal: Number(plan.precio), duracion_dias: plan.duracion_dias }, inicio, vencimiento, membresiaActual });
    } catch (error) {
      next(error);
    }
  }

  // POST /api/membresias/renovar { cliente_id, plan_id, metodo_pago }
  async renovar(req, res, next) {
    try {
      const r = await renovacionService.renovar(req.body, req.session.userId);
      await bitacoraService.desdeReq(req, 'CREACION',
        `Renovó "${r.plan.nombre}" de ${r.cliente.nombre} (${r.inicio} → ${r.vencimiento}), S/ ${r.precio} en ${r.pago.metodo_pago}, ${r.pago.comprobante}`,
        { modulo: 'membresias', entidad: 'pagos', entidad_id: r.pago.id, detalle: { membresia_id: r.membresia.id, inicio: r.inicio, vencimiento: r.vencimiento } });
      require('../../services/correosService').renovacion(r.pago.id); // comprobante por correo (si tiene)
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

  // GET /api/membresias/:id/cambiar/previsualizar?plan_id=
  async previsualizarCambio(req, res, next) {
    try {
      const c = await renovacionService.calcularCambio(req.params.id, req.query.plan_id);
      res.json({ plan: { id: c.plan.id, nombre: c.plan.nombre, precio: c.precio, duracion_dias: c.plan.duracion_dias }, inicio: c.hoy, vencimiento: c.vencimiento, anterior: c.anterior, cliente_id: c.cliente.id });
    } catch (error) {
      next(error);
    }
  }

  // POST /api/membresias/:id/cambiar { plan_id, metodo_pago, partes? }
  async cambiar(req, res, next) {
    try {
      const r = await renovacionService.cambiar({ ...(req.body || {}), membresia_id: req.params.id }, req.session.userId);
      await bitacoraService.desdeReq(req, 'MODIFICACION',
        `Cambió la membresía de ${r.cliente.nombre}: "${r.anterior.tipo}" → "${r.plan.nombre}" (vence ${r.vencimiento}; le quedaban ${r.anterior.diasRestantes} días), S/ ${r.precio} en ${r.pago.metodo_pago}, ${r.pago.comprobante}`,
        { modulo: 'membresias', entidad: 'clientes_membresias', entidad_id: r.membresia.id, detalle: { pago_id: r.pago.id, anterior: r.anterior, nuevo: r.plan.nombre, vencimiento: r.vencimiento } });
      res.status(201).json({ success: true, membresia_id: r.membresia.id, pago_id: r.pago.id, comprobante: r.pago.comprobante, vencimiento: r.vencimiento, anterior: r.anterior.tipo, nuevo: r.plan.nombre });
    } catch (error) {
      next(error);
    }
  }

  // POST /api/membresias/:id/congelar { dias, desde?, motivo }
  async congelar(req, res, next) {
    try {
      const r = await congelamientoService.congelar(req.params.id, req.body || {}, req.session.userId);
      await bitacoraService.desdeReq(req, 'CONGELAMIENTO',
        `Congeló ${r.dias} día(s) la membresía "${r.membresia.tipo}" de ${r.membresia.nombre} (${r.desde} → ${r.hasta}); nuevo vencimiento ${r.nuevoVencimiento}. Motivo: ${req.body.motivo}`,
        { modulo: 'membresias', entidad: 'clientes_membresias', entidad_id: r.membresia.id, detalle: { congelamiento_id: r.id, desde: r.desde, hasta: r.hasta, dias: r.dias, vencimiento: { antes: r.membresia.fecha_vencimiento, despues: r.nuevoVencimiento } } });
      res.status(201).json({ success: true, id: r.id, desde: r.desde, hasta: r.hasta, nuevoVencimiento: r.nuevoVencimiento });
    } catch (error) {
      next(error);
    }
  }

  // POST /api/membresias/congelamientos/:id/terminar
  async terminarCongelamiento(req, res, next) {
    try {
      const r = await congelamientoService.terminar(req.params.id, req.session.userId);
      await bitacoraService.desdeReq(req, 'CONGELAMIENTO',
        `${r.anulado ? 'Anuló' : 'Terminó antes'} el congelamiento #${r.congelamiento.id}: se devolvieron ${r.diasDevueltos} día(s); nuevo vencimiento ${r.nuevoVencimiento}`,
        { modulo: 'membresias', entidad: 'clientes_membresias', entidad_id: r.congelamiento.membresia_id, detalle: { congelamiento_id: r.congelamiento.id, dias_devueltos: r.diasDevueltos } });
      res.json({ success: true, diasDevueltos: r.diasDevueltos, nuevoVencimiento: r.nuevoVencimiento, anulado: r.anulado });
    } catch (error) {
      next(error);
    }
  }

  async listarCongelamientos(req, res, next) {
    try {
      res.json(await congelamientoService.listarPorMembresia(req.params.id));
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
