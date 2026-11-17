const DashboardService = require("../../services/dashboardService");

class DashboardController {
  async getStats(req, res, next) {
    try {
      const stats = await DashboardService.getStats();
      res.json({ success: true, stats: stats });
    } catch (error) {
      next(error); // manejador central: no expone detalles internos
    }
  }

  // Resumen del día (hoy frente a ayer a la misma hora) para el Dashboard
  async resumen(req, res, next) {
    try {
      res.json({ success: true, resumen: await DashboardService.resumen() });
    } catch (error) {
      next(error);
    }
  }
}
module.exports = new DashboardController();
