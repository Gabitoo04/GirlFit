const express = require("express");
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const PagoController = require("../../controllers/panel/pagoController");
const { requireOpcion } = require("../../middlewares/authMiddleware");

// Ver: Pagos o Historial de Ventas (app.js). Crear, editar, anular o borrar: solo con el módulo Pagos.
const soloPagos = requireOpcion("pagos");

// Comprobantes de Yape que suben las socias desde la app (antes de "/:id"): revisar, ver la captura, aprobar o rechazar
const yape = require("../../services/comprobantesYapeService");
const bitacora = require("../../services/bitacoraService");
const conManejo = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
router.get("/comprobantes-yape", soloPagos, conManejo(async (req, res) => res.json(await yape.listar({ estado: req.query.estado }))));
router.get("/comprobantes-yape/:id/imagen", soloPagos, conManejo(async (req, res) => {
  const ruta = await yape.imagen(req.params.id);
  if (!ruta) return res.status(404).json({ error: "No encontramos la captura." });
  res.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  res.type("image/jpeg").sendFile(ruta);
}));
router.post("/comprobantes-yape/:id/aprobar", soloPagos, conManejo(async (req, res) => {
  const r = await yape.aprobar(req.params.id, req.session.userId);
  await bitacora.desdeReq(req, "MODIFICACION", `Aprobó el comprobante de Yape del pago ${r.pago.comprobante || "#" + r.pago.id} (op. ${r.comprobante.operacion})`,
    { modulo: "pagos", entidad: "pagos", entidad_id: r.pago.id, detalle: { estado: { antes: r.antes.estado, despues: "Pagado" }, metodo_pago: { antes: r.antes.metodo_pago, despues: "Yape" } } });
  res.json({ ok: true, comprobante: r.pago.comprobante });
}));
router.post("/comprobantes-yape/:id/rechazar", soloPagos, conManejo(async (req, res) => {
  const r = await yape.rechazar(req.params.id, (req.body || {}).motivo, req.session.userId);
  await bitacora.desdeReq(req, "MODIFICACION", `Rechazó el comprobante de Yape del pago #${r.comprobante.pago_id}: ${r.motivo}`,
    { modulo: "pagos", entidad: "pagos", entidad_id: r.comprobante.pago_id });
  res.json({ ok: true });
}));

// Canjear la nota de venta por boleta o factura (a pedido de la clienta) y consultar el RUC para la factura
const facturacion = require("../../services/facturacion");
router.get("/ruc/:ruc", soloPagos, conManejo(async (req, res) => res.json(await require("../../services/consultaRucService").consultar(req.params.ruc))));
router.post("/:id/canjear/vista", soloPagos, conManejo(async (req, res) => res.json(await facturacion.vistaPrevia(req.params.id, req.body || {}))));
router.post("/:id/canjear", soloPagos, conManejo(async (req, res) => {
  const r = await facturacion.canjear(req.params.id, req.body || {}, req.session.userId);
  await bitacora.desdeReq(req, "CREACION", `Canjeó la nota de venta ${r.nota_venta} por la ${r.tipo.toLowerCase()} ${r.comprobante} a nombre de ${r.cliente} (${r.documento}), S/ ${r.total.toFixed(2)}`,
    { modulo: "pagos", entidad: "pagos", entidad_id: Number(req.params.id) });
  res.status(201).json(r);
}));

router.get("/", PagoController.getAll.bind(PagoController));
router.get("/:id", PagoController.getById.bind(PagoController));
router.post("/", soloPagos, PagoController.create.bind(PagoController));
router.put("/:id", soloPagos, PagoController.update.bind(PagoController));
router.post("/:id/anular", soloPagos, PagoController.anular.bind(PagoController));
router.delete("/:id", soloPagos, PagoController.delete.bind(PagoController));

module.exports = router;
