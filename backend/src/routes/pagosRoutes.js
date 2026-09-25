const express = require("express");
const router = express.Router();
const PagoController = require("../controllers/PagoController");



router.get("/", PagoController.getAll.bind(PagoController));
router.get("/:id", PagoController.getById.bind(PagoController));
router.post("/", PagoController.create.bind(PagoController));
router.put("/:id", PagoController.update.bind(PagoController));
router.delete("/:id", PagoController.delete.bind(PagoController));

module.exports = router;
