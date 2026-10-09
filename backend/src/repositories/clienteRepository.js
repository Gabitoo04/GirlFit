const { Cliente } = require('../models');

class ClienteRepository {
  async findAll() {
    const { Op } = require('sequelize');
    return await Cliente.findAll({
      where: {
        estado: { [Op.ne]: 'Eliminado' }
      },
      order: [['id', 'DESC']]
    });
  }

  async findById(id) {
    return await Cliente.findByPk(id);
  }

  async findByDocumentoOrCorreo(documento, correo, excluirId = null) {
    const { Op } = require('sequelize');
    // Solo comparar los campos informados: { correo: null } se traduce a "correo IS NULL"
    // y encontraría a cualquier cliente sin correo.
    const criterios = [];
    if (documento) criterios.push({ documento });
    if (correo) criterios.push({ correo });
    if (criterios.length === 0) return null;
    const where = { [Op.or]: criterios };
    if (excluirId) where.id = { [Op.ne]: excluirId };
    return await Cliente.findOne({ where });
  }

  async create(data) {
    return await Cliente.create(data);
  }

  async update(id, data) {
    const cliente = await this.findById(id);
    if (!cliente) return null;
    return await cliente.update(data);
  }

  async logicalDelete(id) {
    const cliente = await this.findById(id);
    if (!cliente) return null;
    return await cliente.update({ estado: 'Eliminado' });
  }
}

module.exports = new ClienteRepository();
