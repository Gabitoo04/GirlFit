const express = require("express");
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const MembresiaController = require("../../controllers/panel/membresiaController");

router.get("/catalogo", MembresiaController.getCatalogo.bind(MembresiaController));

// Renovación: deben ir antes de "/:id"
router.get("/renovar/previsualizar", MembresiaController.previsualizarRenovacion.bind(MembresiaController));
router.post("/renovar", MembresiaController.renovar.bind(MembresiaController));

// Congelamiento (pausa) de membresías
router.post("/congelamientos/:id/terminar", MembresiaController.terminarCongelamiento.bind(MembresiaController));
router.get("/:id/congelamientos", MembresiaController.listarCongelamientos.bind(MembresiaController));
router.get("/:id/cambiar/previsualizar", MembresiaController.previsualizarCambio.bind(MembresiaController));
router.post("/:id/cambiar", MembresiaController.cambiar.bind(MembresiaController));
router.post("/:id/congelar", MembresiaController.congelar.bind(MembresiaController));

router.get("/historial/:clienteId", MembresiaController.historial.bind(MembresiaController)); // antes de "/:id"
router.get("/", MembresiaController.getAll.bind(MembresiaController));
router.get("/:id", MembresiaController.getById.bind(MembresiaController));
// Crear, editar o cancelar a mano es del módulo Membresías; con solo "Pagos" se renueva o se cambia (cobrando)
const { requireOpcion } = require('../../middlewares/authMiddleware');
const soloMembresias = requireOpcion('membresias');
router.post("/", soloMembresias, MembresiaController.create.bind(MembresiaController));
router.put("/:id", soloMembresias, MembresiaController.update.bind(MembresiaController));
router.delete("/:id", soloMembresias, MembresiaController.delete.bind(MembresiaController));

module.exports = router;
