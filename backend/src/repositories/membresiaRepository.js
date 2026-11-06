const { Op } = require("sequelize");
const { ClienteMembresia, Cliente } = require("../models");

class MembresiaRepository {
  // Las repetidas (duplicada_de) no se listan: son un borrado lógico
  async findAll() {
    return await ClienteMembresia.findAll({
      where: { duplicada_de: null },
      include: [{ model: Cliente }]
    });
  }
  // Una página de membresías (búsqueda por clienta, DNI, tipo o estado) y el total
  async buscarPagina({ like, q, porPagina, offset }) {
    const where = { duplicada_de: null, ...(q ? { [Op.or]: [
      { '$Cliente.nombre$': { [Op.like]: like } }, { '$Cliente.documento$': { [Op.like]: like } },
      { tipo: { [Op.like]: like } }, { estado: { [Op.like]: like } }
    ] } : {}) };
    const { rows, count } = await ClienteMembresia.findAndCountAll({
      where, include: [{ model: Cliente }], order: [['id', 'DESC']], limit: porPagina, offset, subQuery: false, distinct: true
    });
    return { filas: rows, total: count };
  }

  async findById(id) {
    return await ClienteMembresia.findByPk(id, {
      include: [{ model: Cliente }]
    });
  }
  async create(data) {
    return await ClienteMembresia.create(data);
  }
  async update(id, data) {
    const record = await ClienteMembresia.findByPk(id);
    if (record) {
      return await record.update(data);
    }
    return null;
  }
  async delete(id) {
    const record = await ClienteMembresia.findByPk(id);
    if (record) {
      // Borrado lógico: sus pagos siguen apuntando a ella (historial contable)
      await record.update({ estado: 'Cancelada' });
      return record;
    }
    return false;
  }
}

module.exports = new MembresiaRepository();
