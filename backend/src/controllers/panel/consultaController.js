// Consultas externas (DNI)
const consultaDni = require('../../services/consultaDniService');

module.exports = {
  async dni(req, res, next) {
    try { res.json(await consultaDni.consultar(req.params.numero)); } catch (e) { next(e); }
  }
};
