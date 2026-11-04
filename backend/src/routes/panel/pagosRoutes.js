const express = require("express");
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const PagoController = require("../../controllers/panel/pagoController");
const { requireOpcion } = require("../../middlewares/authMiddleware");

// Ver: Pagos o Historial de Ventas (app.js). Crear, editar, anular o borrar: solo con el módulo Pagos.
const soloPagos = requireOpcion("pagos");

router.get("/", PagoController.getAll.bind(PagoController));
router.get("/:id", PagoController.getById.bind(PagoController));
router.post("/", soloPagos, PagoController.create.bind(PagoController));
router.put("/:id", soloPagos, PagoController.update.bind(PagoController));
router.post("/:id/anular", soloPagos, PagoController.anular.bind(PagoController));
router.delete("/:id", soloPagos, PagoController.delete.bind(PagoController));

module.exports = router;
