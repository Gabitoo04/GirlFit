// Bitácora: actividad reciente para el Dashboard
const bitacoraService = require('../../services/bitacoraService');

module.exports = {
  async reciente(req, res, next) {
    try { res.json(await bitacoraService.reciente()); } catch (e) { next(e); }
  }
};
