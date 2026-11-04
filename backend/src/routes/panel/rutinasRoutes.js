const express = require("express");
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const RutinaController = require("../../controllers/panel/rutinaController");



router.get("/", RutinaController.getAll.bind(RutinaController));
// Rutinas asignadas a clientas (antes de "/:id")
router.get("/asignaciones", RutinaController.asignaciones.bind(RutinaController));
router.get("/clientas", RutinaController.buscarClientas.bind(RutinaController));
router.post("/asignaciones", RutinaController.asignar.bind(RutinaController));
router.put("/asignaciones/:id/finalizar", RutinaController.finalizar.bind(RutinaController));
router.get("/:id", RutinaController.getById.bind(RutinaController));
router.post("/", RutinaController.create.bind(RutinaController));
router.put("/:id", RutinaController.update.bind(RutinaController));
router.delete("/:id", RutinaController.delete.bind(RutinaController));

module.exports = router;
