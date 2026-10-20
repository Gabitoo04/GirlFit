// Reconocimiento facial: estado del motor y análisis de cuadros para registrar rostros
const registro = require('../../services/facial/registro');

module.exports = {
  async estado(req, res, next) {
    try { res.json(await registro.estado()); } catch (e) { next(e); }
  },
  async analizar(req, res, next) {
    try { res.json(await registro.analizar(req.body)); } catch (e) { next(e); }
  }
};
