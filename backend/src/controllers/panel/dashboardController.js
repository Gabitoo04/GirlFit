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
}
module.exports = new DashboardController();
