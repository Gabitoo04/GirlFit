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

router.get("/", MembresiaController.getAll.bind(MembresiaController));
router.get("/:id", MembresiaController.getById.bind(MembresiaController));
router.post("/", MembresiaController.create.bind(MembresiaController));
router.put("/:id", MembresiaController.update.bind(MembresiaController));
router.delete("/:id", MembresiaController.delete.bind(MembresiaController));

module.exports = router;
