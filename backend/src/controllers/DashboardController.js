const DashboardService = require("../services/DashboardService");

class DashboardController {
  async getStats(req, res) {
    try {
      const stats = await DashboardService.getStats();
      res.json({ success: true, stats: stats });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }
}
module.exports = new DashboardController();
