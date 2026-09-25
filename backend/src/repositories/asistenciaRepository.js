const { Asistencia, Cliente } = require('../models');
class AsistenciaRepository {
  async registrar(cliente_id, metodo, estado, notas) {
    return await Asistencia.create({ cliente_id, metodo_ingreso: metodo, estado, notas });
  }
  async listarHoy() {
    const { Op } = require('sequelize');
    const hoy = new Date();
    hoy.setHours(0,0,0,0);
    return await Asistencia.findAll({
      where: { fecha_hora: { [Op.gte]: hoy } },
      include: [{ model: Cliente, attributes: ['nombre', 'documento'] }],
      order: [['fecha_hora', 'DESC']]
    });
  }
}
module.exports = new AsistenciaRepository();