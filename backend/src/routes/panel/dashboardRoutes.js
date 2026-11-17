const express = require("express");
const router = require('../../utils/router').crearRouter(); // ids revisados (utils/router.js)
const DashboardController = require("../../controllers/panel/dashboardController");

router.get("/stats", DashboardController.getStats.bind(DashboardController));
router.get("/resumen", DashboardController.resumen.bind(DashboardController));

module.exports = router;
