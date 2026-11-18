const express = require("express");
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const ProductoController = require("../../controllers/panel/productoController");



router.get("/", ProductoController.getAll.bind(ProductoController));
router.get("/:id", ProductoController.getById.bind(ProductoController));
// Fotos del producto para el panel (también de los inactivos), con caché; la versión va en ?v=
router.get("/:id/foto/:n", require('../../services/fotosPublicasService').servirProductoPanel);
router.post("/", ProductoController.create.bind(ProductoController));
router.put("/:id", ProductoController.update.bind(ProductoController));
router.delete("/:id", ProductoController.delete.bind(ProductoController));

module.exports = router;
