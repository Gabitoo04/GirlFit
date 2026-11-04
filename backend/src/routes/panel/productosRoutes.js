const express = require("express");
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const ProductoController = require("../../controllers/panel/productoController");



router.get("/", ProductoController.getAll.bind(ProductoController));
router.get("/:id", ProductoController.getById.bind(ProductoController));
router.post("/", ProductoController.create.bind(ProductoController));
router.put("/:id", ProductoController.update.bind(ProductoController));
router.delete("/:id", ProductoController.delete.bind(ProductoController));

module.exports = router;
